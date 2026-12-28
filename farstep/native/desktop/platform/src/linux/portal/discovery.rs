use ashpd::desktop::screencast::{Screencast, SourceType};
use ashpd::zbus;

use super::super::protocol::{Failure, Result, Source};
use super::super::{clipboard, direct};
use super::APP_ID;

fn missing(error: &ashpd::Error) -> bool {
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

pub struct Discovery {
    pub sources: Vec<Source>,
    pub control: Result<&'static str>,
    pub clipboard: Result<&'static str>,
}

pub async fn discover() -> Result<Discovery> {
    let bus = zbus::Connection::session()
        .await
        .map_err(|e| Failure::new("prerequisite", e))?;
    ashpd::register_host_app_with_connection(bus.clone(), APP_ID.parse()?).await?;
    let sources: Vec<_> = match Screencast::with_connection(bus).await {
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
        Err(e) if missing(&e) => Vec::new(),
        Err(e) => return Err(Failure::new("backend-error", e)),
    };
    let (control, clipboard) = if sources.contains(&Source::Monitor) {
        match direct::discover() {
            Ok(direct) => (
                direct.control.then_some(direct::BACKEND).ok_or_else(|| {
                    Failure::new(
                        "missing-protocol",
                        "Direct control requires one Wayland seat, a virtual keyboard and an \
                         output-bound virtual pointer",
                    )
                }),
                direct
                    .clipboard
                    .then_some(clipboard::BACKEND)
                    .ok_or_else(|| {
                        Failure::new(
                            "missing-protocol",
                            "Wayland data-control interface unavailable",
                        )
                    }),
            ),
            Err(e) => (Err(e.clone()), Err(e)),
        }
    } else {
        let error = Failure::new(
            "missing-protocol",
            "Direct control requires monitor capture",
        );
        (Err(error.clone()), Err(error))
    };
    Ok(Discovery {
        sources,
        control,
        clipboard,
    })
}
