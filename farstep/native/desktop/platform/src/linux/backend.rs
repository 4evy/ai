use std::path::Path;
use std::sync::atomic::Ordering;

use farstep_desktop_api::{Backend, DesktopSession, SessionInfo, WorkspaceLease};
use farstep_protocol::*;
use tokio_util::sync::CancellationToken;

use super::{portal, session, workspace};

pub async fn inspect() -> Result<String> {
    serde_json::to_string(&Linux.inspect(None).await?)
        .map_err(|error| Failure::new("backend-error", error))
}

pub struct Linux;
#[async_trait::async_trait]
impl Backend for Linux {
    fn platform(&self) -> &'static str {
        "linux"
    }

    fn maintenance_gate(&self, state: &Path) -> Result<Box<dyn Send>> {
        Ok(Box::new(
            super::maintenance_gate(state).map_err(Failure::from)?,
        ))
    }

    async fn inspect(&self, session: Option<SessionInfo>) -> Result<Inspection> {
        let (discovery, workspace) = tokio::join!(portal::discover(), workspace::backend());
        let discovery = discovery.map_err(Failure::from)?;
        let capture = if discovery.private {
            Ok("private-screencopy")
        } else if discovery.sources.is_empty() {
            Err(super::protocol::Failure::new(
                "missing-protocol",
                "ScreenCast portal/source unavailable",
            ))
        } else {
            Ok("portal-screencast")
        };
        let control = capture.as_ref().and(discovery.control.as_ref());
        let clipboard = control.and(discovery.clipboard.as_ref());
        let controlled = session.as_ref().is_some_and(|s| s.control);
        Ok(Inspection {
            status: "ok",
            operations: [
                ("capture", capture.as_ref(), session.is_some()),
                ("keyboard", control, controlled),
                ("pointer", control, controlled),
                (
                    "clipboard",
                    clipboard,
                    session.as_ref().is_some_and(|s| s.clipboard),
                ),
                ("open", workspace.as_ref(), workspace.is_ok()),
            ]
            .into_iter()
            .map(|(operation, result, granted)| OperationAvailability {
                operation,
                available: result.is_ok(),
                requestable: result.is_ok_and(|backend| backend.starts_with("portal-")),
                granted,
                backend: result.ok().map(|name| (*name).to_owned()),
                reason: result.err().map(|error| error.message.clone()),
            })
            .collect(),
            sources: discovery.sources,
            session_id: session.map(|s| s.id),
        })
    }

    async fn create_session(
        &self,
        source: Source,
        control: bool,
        output_name: Option<&str>,
        state: &Path,
    ) -> Result<Box<dyn DesktopSession>> {
        let portal = portal::Portal::create(source.clone(), control, output_name, state)
            .await
            .map_err(Failure::from)?;
        Ok(Box::new(session::Session::new(source, portal)))
    }

    async fn open(&self, uri: &str) -> Result<Box<dyn WorkspaceLease>> {
        Ok(Box::new(portal::open(uri).await.map_err(Failure::from)?))
    }
}

#[async_trait::async_trait]
impl DesktopSession for session::Session {
    fn id(&self) -> &str {
        &self.id
    }

    fn source(&self) -> &Source {
        &self.source
    }

    fn backend_name(&self) -> &'static str {
        if matches!(&self.portal.handle, portal::Handle::Private) {
            "private-sway"
        } else {
            self.portal.backend.name()
        }
    }

    fn info(&self) -> SessionInfo {
        SessionInfo {
            id: self.id.clone(),
            control: self.control(),
            clipboard: self.control()
                && (self.portal.clipboard.is_some() || self.portal.data_control),
        }
    }

    fn live(&self) -> bool {
        self.portal.live.load(Ordering::Acquire)
    }

    fn capture_stopped(&self) -> CancellationToken {
        self.portal.capture.stopped.clone()
    }

    async fn invalidated(&mut self) -> bool {
        session::Session::invalidated(self)
    }

    fn receipt(&self) -> Option<Receipt> {
        self.receipt()
    }

    fn reset_receipt(&mut self) {
        self.reset_receipt()
    }

    async fn invalidate(&mut self) {
        self.invalidate().await
    }

    async fn close(&mut self) {
        self.close().await
    }

    async fn capture(&mut self) -> Result<(Frame, Vec<u8>)> {
        self.capture().await.map_err(Into::into)
    }

    async fn input(&mut self, input: Input) -> Result<Option<Receipt>> {
        self.input(input).await.map_err(Into::into)
    }
}

#[async_trait::async_trait]
impl WorkspaceLease for workspace::Lease {
    fn id(&self) -> &str {
        &self.id
    }

    async fn release(self: Box<Self>) -> Result<()> {
        (*self).release().await.map_err(Into::into)
    }
}
