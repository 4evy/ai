use std::collections::HashMap;

use zbus::OwnedFd;

use super::super::protocol::Result;
use super::prerequisite;

// Keep these signatures aligned with extensions/shared/protocol.ts's
// introspection XML
#[zbus::proxy(
    interface = "org.farstep.Workspaces1",
    default_service = "org.farstep.Workspaces",
    default_path = "/org/farstep/Workspaces"
)]
pub(super) trait Workspaces {
    fn inspect(&self) -> zbus::Result<String>;
    fn busy(&self) -> zbus::Result<u32>;
    fn open(
        &self,
        id: &str,
        uri: &str,
        profile: &str,
        environment: &HashMap<String, String>,
    ) -> zbus::Result<u32>;
    fn launch(
        &self,
        id: &str,
        arguments: &[String],
        environment: &HashMap<String, String>,
        directory: &str,
        descriptors: &[OwnedFd],
    ) -> zbus::Result<u32>;
    fn status(&self, id: &str) -> zbus::Result<(bool, bool, i32)>;
    fn ready(&self, id: &str) -> zbus::Result<()>;
    fn release(&self, id: &str) -> zbus::Result<bool>;
}

pub(super) async fn session_bus() -> Result<zbus::Connection> {
    zbus::Connection::session().await.map_err(prerequisite)
}

pub async fn backend() -> Result<&'static str> {
    let inspect: serde_json::Value =
        serde_json::from_str(&inspect().await?).map_err(prerequisite)?;
    const BACKEND: &str = "sway-workspace";
    (inspect["backend"].as_str() == Some(BACKEND))
        .then_some(BACKEND)
        .ok_or_else(|| prerequisite("Workspace broker did not report the Sway backend"))
}

pub async fn inspect() -> Result<String> {
    let bus = session_bus().await?;
    WorkspacesProxy::new(&bus)
        .await
        .map_err(prerequisite)?
        .inspect()
        .await
        .map_err(prerequisite)
}

pub async fn busy() -> Result<u32> {
    let bus = session_bus().await?;
    WorkspacesProxy::new(&bus)
        .await
        .map_err(prerequisite)?
        .busy()
        .await
        .map_err(prerequisite)
}
