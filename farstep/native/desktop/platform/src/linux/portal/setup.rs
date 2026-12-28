use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::AtomicBool;

use ashpd::desktop::PersistMode;
use ashpd::desktop::screencast::{
    CursorMode, Screencast, SelectSourcesOptions, SourceType, Stream,
};
use ashpd::zbus;

use super::super::protocol::{Failure, Result, Source};
use super::super::{capture, direct};
use super::tokens::{restore_error, take_token, write_token};
use super::{APP_ID, Handle, Portal};

static REGISTERED_OWNER: tokio::sync::Mutex<Option<String>> = tokio::sync::Mutex::const_new(None);

pub(super) struct CastSetup {
    cast: Screencast,
    pub(super) bus: zbus::Connection,
    source_type: SourceType,
    cursor: Option<CursorMode>,
}

impl CastSetup {
    pub(super) async fn connect(source: Source) -> Result<Self> {
        // Register ashpd's shared sender once per portal owner before making
        // any session calls
        let mut registered = REGISTERED_OWNER.lock().await;
        let cast = Screencast::new().await?;
        let bus = cast.connection().clone();
        let owner = zbus::fdo::DBusProxy::new(&bus)
            .await
            .map_err(|error| Failure::new("backend-error", error))?
            .get_name_owner(
                "org.freedesktop.portal.Desktop"
                    .try_into()
                    .map_err(|e| Failure::new("prerequisite", e))?,
            )
            .await
            .map_err(|error| Failure::new("backend-error", error))?
            .to_string();
        if registered.as_ref() != Some(&owner) {
            ashpd::register_host_app_with_connection(bus.clone(), APP_ID.parse()?).await?;
            *registered = Some(owner);
        }
        drop(registered);
        let source_type = match source {
            Source::Monitor => SourceType::MONITOR,
            Source::Window => SourceType::WINDOW,
        };
        if !cast.available_source_types().await?.contains(source_type) {
            return Err(Failure::new(
                "missing-protocol",
                "Requested ScreenCast portal source type is unavailable",
            ));
        }
        let cursor = if cast.version() >= 2 {
            let modes = cast.available_cursor_modes().await?;
            [
                CursorMode::EMBEDDED,
                CursorMode::HIDDEN,
                CursorMode::METADATA,
            ]
            .into_iter()
            .find(|mode| modes.contains(*mode))
        } else {
            None
        };
        Ok(Self {
            cast,
            bus,
            source_type,
            cursor,
        })
    }

    pub(super) async fn select(&self, token_path: Option<&Path>) -> Result<SelectedSession> {
        let handle = Handle::new(self.cast.create_session(Default::default()).await?);
        let session = &handle.session;
        let persist = self.cast.version() >= 4;
        let token = take_token(token_path.filter(|_| persist))?;
        let token = token.as_deref();
        self.cast
            .select_sources(
                session,
                SelectSourcesOptions::default()
                    .set_sources(self.source_type)
                    .set_multiple(false)
                    .set_cursor_mode(self.cursor)
                    .set_persist_mode(persist.then_some(PersistMode::ExplicitlyRevoked))
                    .set_restore_token(token),
            )
            .await
            .map_err(|e| restore_error(e, token))?
            .response()?;
        let response = self
            .cast
            .start(session, None, Default::default())
            .await
            .map_err(|e| restore_error(e, token))?
            .response()?;
        let [stream] = response.streams() else {
            return Err(Failure::new(
                "mapping-unavailable",
                "Portal returned an ambiguous stream selection",
            ));
        };
        if stream
            .source_type()
            .is_some_and(|kind| kind != self.source_type)
        {
            return Err(Failure::new(
                "mapping-unavailable",
                "Portal returned a different source kind",
            ));
        }
        let fd = self
            .cast
            .open_pipe_wire_remote(session, Default::default())
            .await?;
        Ok(SelectedSession {
            handle,
            stream: stream.clone(),
            restore: response.restore_token().map(str::to_owned),
            fd,
        })
    }
}

pub(super) struct SelectedSession {
    handle: Handle,
    stream: Stream,
    restore: Option<String>,
    fd: std::os::fd::OwnedFd,
}

impl SelectedSession {
    pub(super) async fn finish(
        self,
        token_path: &Path,
        bus: zbus::Connection,
        output: Option<&str>,
    ) -> Result<Portal> {
        let Self {
            handle,
            stream,
            restore,
            fd,
        } = self;
        // Preserve the user's grant even if capture or input startup fails
        if let Some(token) = restore {
            write_token(token_path, &token)?;
        }
        let input = match output {
            Some(output) => Some(direct::Direct::connect(output).await?),
            None => None,
        };
        let capture = capture::Capture::new(fd, &stream)?;
        let live = Arc::new(AtomicBool::new(true));
        let monitors = handle.monitor(bus, &live);
        Ok(Portal {
            _monitors: monitors,
            handle,
            stream,
            capture,
            input,
            live,
        })
    }
}
