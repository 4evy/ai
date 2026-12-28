mod bus;
mod launch;
mod lease;
mod proxy;
mod scope;

pub use bus::{backend, busy, inspect};
pub use launch::{child, run};
pub use proxy::run as app;

use super::protocol::Failure;

pub struct Lease {
    pub id: String,
    bus: zbus::Connection,
    profile: Option<tempfile::TempDir>,
}

fn prerequisite(error: impl std::fmt::Display) -> Failure {
    Failure::new(
        "prerequisite",
        format!(
            "Sway workspace isolation is unavailable: {error}; enable the Farstep workspace rules \
             and desktop service in Sway"
        ),
    )
}
