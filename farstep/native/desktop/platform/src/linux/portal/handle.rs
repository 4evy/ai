use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use ashpd::desktop::Session;
use ashpd::desktop::screencast::Screencast;
use ashpd::zbus;
use futures_util::StreamExt;

pub struct Handle {
    pub(super) session: Arc<Session<Screencast>>,
    closed: Arc<AtomicBool>,
}

impl Handle {
    pub(super) fn new(session: Session<Screencast>) -> Self {
        Self {
            session: Arc::new(session),
            closed: Arc::new(AtomicBool::new(false)),
        }
    }

    pub async fn close(&self) {
        if !self.closed.swap(true, Ordering::AcqRel) {
            let _ = self.session.close().await;
        }
    }

    pub(super) fn monitor(
        &self,
        bus: zbus::Connection,
        live: &Arc<AtomicBool>,
    ) -> tokio::task::JoinSet<()> {
        let mut monitors = tokio::task::JoinSet::new();
        let session = self.session.clone();
        let closed = self.closed.clone();
        let session_live = live.clone();
        monitors.spawn(async move {
            if let Ok(mut changes) = session.receive_closed().await {
                let _ = changes.next().await;
            }
            closed.store(true, Ordering::Release);
            session_live.store(false, Ordering::Release);
        });
        let owner_closed = self.closed.clone();
        let owner_live = live.clone();
        monitors.spawn(async move {
            if let Ok(proxy) = zbus::Proxy::new(
                &bus,
                "org.freedesktop.portal.Desktop",
                "/org/freedesktop/portal/desktop",
                "org.freedesktop.portal.Desktop",
            )
            .await
                && let Ok(mut changes) = proxy.receive_owner_changed().await
            {
                let _ = changes.next().await;
            }
            owner_closed.store(true, Ordering::Release);
            owner_live.store(false, Ordering::Release);
        });
        monitors
    }
}

impl Drop for Handle {
    fn drop(&mut self) {
        if !self.closed.swap(true, Ordering::AcqRel) {
            let session = self.session.clone();
            tokio::spawn(async move {
                let _ = session.close().await;
            });
        }
    }
}
