use ashpd::desktop::clipboard::Clipboard;
use ashpd::desktop::remote_desktop::{DeviceType, RemoteDesktop};
use ashpd::desktop::screencast::{Screencast, SourceType};
use ashpd::zbus;

use super::super::direct;
use super::super::protocol::{Failure, MAX_URI_BYTES, Result, Source};
use super::APP_ID;

pub async fn connection() -> Result<zbus::Connection> {
    require_wayland()?;
    let connection = zbus::Connection::session()
        .await
        .map_err(|e| Failure::new("prerequisite", e))?;
    ashpd::register_host_app_with_connection(connection.clone(), APP_ID.parse()?).await?;
    Ok(connection)
}

pub(super) fn require_wayland() -> Result<()> {
    if std::env::var_os("WAYLAND_DISPLAY").is_none() {
        return Err(Failure::new(
            "unsupported-platform",
            "Wayland graphical-session environment is required; X11 is unsupported",
        ));
    }
    Ok(())
}

pub fn missing(error: &ashpd::Error) -> bool {
    matches!(
        error,
        ashpd::Error::PortalNotFound(_) | ashpd::Error::RequiresVersion(_, _)
    ) || matches!(
        error,
        ashpd::Error::Zbus(zbus::Error::MethodError(name, _, _))
            if matches!(
                name.as_str(),
                "org.freedesktop.DBus.Error.UnknownMethod"
                    | "org.freedesktop.DBus.Error.UnknownInterface"
            )
    )
}

pub(super) fn devices() -> DeviceType {
    DeviceType::KEYBOARD | DeviceType::POINTER
}

// A partial device mask cannot serve Farstep's combined control session
// Never switch to compositor input after a portal denial
pub(super) async fn remote(bus: &zbus::Connection) -> Result<Option<RemoteDesktop>> {
    let proxy = match RemoteDesktop::with_connection(bus.clone()).await {
        Ok(proxy) => proxy,
        Err(e) if missing(&e) => return Ok(None),
        Err(e) => return Err(e.into()),
    };
    if !proxy.available_device_types().await?.contains(devices()) {
        return Err(Failure::new(
            "missing-protocol",
            "RemoteDesktop must offer both keyboard and pointer devices",
        ));
    }
    Ok(Some(proxy))
}

pub struct Discovery {
    pub sources: Vec<Source>,
    pub private: bool,
    pub control: Result<&'static str>,
    pub clipboard: Result<&'static str>,
}

fn direct_control(capabilities: &direct::Capabilities) -> Result<&'static str> {
    if !capabilities.control {
        return Err(Failure::new(
            "missing-protocol",
            "Direct control requires one Wayland seat, a virtual keyboard and an output-bound \
             virtual pointer",
        ));
    }
    Ok("compositor-socket")
}

fn data_control(capabilities: &direct::Capabilities) -> Result<&'static str> {
    if !capabilities.clipboard {
        return Err(Failure::new(
            "missing-protocol",
            "Clipboard interfaces unavailable",
        ));
    }
    Ok("data-control")
}

pub async fn discover() -> Result<Discovery> {
    if std::env::var("FARSTEP_NESTED_DESKTOP").as_deref() == Ok("cosmic") {
        let direct = direct::discover()?;
        return Ok(Discovery {
            sources: vec![Source::Monitor],
            private: true,
            control: direct_control(&direct),
            clipboard: data_control(&direct),
        });
    }
    let bus = connection().await?;
    let cast = Screencast::with_connection(bus.clone()).await;
    let sources = match &cast {
        Ok(cast) => {
            let mask = cast.available_source_types().await?;
            [
                (SourceType::MONITOR, Source::Monitor),
                (SourceType::WINDOW, Source::Window),
            ]
            .into_iter()
            .filter_map(|(flag, source)| mask.contains(flag).then_some(source))
            .collect()
        }
        Err(e) if missing(e) => Vec::new(),
        Err(e) => return Err(Failure::new("backend-error", e)),
    };
    let (control, clipboard) = match remote(&bus).await {
        Ok(Some(proxy)) => {
            let clipboard = if proxy.version() >= 2 {
                match Clipboard::with_connection(bus).await {
                    Ok(_) => Ok("portal-clipboard"),
                    Err(e) if missing(&e) => direct::discover().and_then(|d| data_control(&d)),
                    Err(e) => Err(e.into()),
                }
            } else {
                direct::discover().and_then(|d| data_control(&d))
            };
            (Ok("portal-remote-desktop"), clipboard)
        }
        Ok(None) if sources.contains(&Source::Monitor) => match direct::discover() {
            Ok(direct) => (direct_control(&direct), data_control(&direct)),
            Err(e) => (Err(e.clone()), Err(e)),
        },
        Ok(None) => {
            let error = Failure::new(
                "missing-protocol",
                "Direct control requires monitor capture",
            );
            (Err(error.clone()), Err(error))
        }
        Err(e) => (Err(e.clone()), Err(e)),
    };
    Ok(Discovery {
        sources,
        private: false,
        control,
        clipboard,
    })
}

pub async fn open(uri: &str) -> Result<super::super::workspace::Lease> {
    if uri.len() > MAX_URI_BYTES {
        return Err(Failure::new("invalid-request", "URI exceeds limit"));
    }
    let parsed: ashpd::Uri = uri
        .parse()
        .map_err(|e| Failure::new("invalid-request", e))?;
    require_wayland()?;
    let bus = ::zbus::Connection::session()
        .await
        .map_err(|error| Failure::new("prerequisite", error))?;
    super::super::workspace::Lease::open(bus, parsed.as_str()).await
}
