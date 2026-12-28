mod discovery;
mod handle;
mod setup;
mod tokens;

use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::AtomicBool;

use ashpd::desktop::screencast::Stream;
pub use discovery::discover;
use handle::Handle;
use setup::CastSetup;
use tokens::token_path;

use super::protocol::{Failure, Result, Source};
use super::{capture, direct, require_sway_session};

pub const APP_ID: &str = "org.farstep.Farstep";
pub const BACKEND: &str = "portal-screencast";

pub struct Portal {
    // Abort observers before dropping the session handle and capture resources
    _monitors: tokio::task::JoinSet<()>,
    handle: Handle,
    pub stream: Stream,
    pub capture: capture::Capture,
    pub input: Option<direct::Direct>,
    pub live: Arc<AtomicBool>,
}

impl Portal {
    pub async fn create(
        source: Source,
        control: bool,
        output_name: Option<&str>,
        state: &Path,
    ) -> Result<Self> {
        require_sway_session()?;
        let output = if control {
            if source != Source::Monitor {
                return Err(Failure::new(
                    "mapping-unavailable",
                    "Direct input cannot bind a window capture",
                ));
            }
            Some(output_name.filter(|name| !name.is_empty()).ok_or_else(|| {
                Failure::new(
                    "mapping-unavailable",
                    "Direct input requires an explicit outputName selected by the user",
                )
            })?)
        } else {
            None
        };
        let token_path = token_path(state, &source, control)?;
        let setup = CastSetup::connect(source).await?;
        let selected = match setup.select(Some(&token_path)).await {
            Err(e) if e.code == "invalid-restore-token" => setup.select(None).await?,
            result => result?,
        };
        selected.finish(&token_path, setup.bus, output).await
    }

    pub fn data_control(&self) -> bool {
        self.input
            .as_ref()
            .is_some_and(|direct| direct.data_control)
    }

    pub(super) async fn close(&self) {
        self.handle.close().await;
    }
}
