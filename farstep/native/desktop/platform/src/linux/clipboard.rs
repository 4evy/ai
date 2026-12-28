use std::io::{Read, Write};
use std::process::Stdio;
use std::sync::Mutex;

use backon::{BlockingRetryable, ConstantBuilder};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use super::portal::Portal;
use super::protocol::{Failure, MAX_REQUEST, Receipt, Result};

pub const BACKEND: &str = "data-control";

const OWNERSHIP_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(10);
// Leave time for the worker to report readiness before its parent times out
const OWNERSHIP_OBSERVATION_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(9);
const OWNERSHIP_POLL_INTERVAL: std::time::Duration = std::time::Duration::from_millis(10);
const OWNERSHIP_READY: u8 = 1;

pub struct Owner {
    _child: tokio::process::Child,
}

pub async fn publish(portal: &Portal, text: &str, effects: &Mutex<Receipt>) -> Result<Owner> {
    if !portal.data_control() {
        return Err(Failure::new(
            "unsupported-text",
            "Sway data-control clipboard is unavailable",
        ));
    }
    if let Ok(mut receipt) = effects.lock() {
        receipt.mechanism = BACKEND;
        receipt.partial = true;
    }
    let executable = std::env::current_exe().map_err(|e| Failure::new("prerequisite", e))?;
    let mut child = tokio::process::Command::new(executable)
        .args(["clipboard", "worker"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| Failure::new("backend-error", e))?;
    let mut input = child
        .stdin
        .take()
        .ok_or_else(|| Failure::new("backend-error", "Clipboard worker stdin unavailable"))?;
    input
        .write_all(text.as_bytes())
        .await
        .map_err(|e| Failure::new("backend-error", e))?;
    drop(input);
    let mut output = child
        .stdout
        .take()
        .ok_or_else(|| Failure::new("backend-error", "Clipboard worker readiness unavailable"))?;
    let mut ready = [0_u8; 1];
    tokio::time::timeout(OWNERSHIP_TIMEOUT, output.read_exact(&mut ready))
        .await
        .map_err(|_| Failure::new("backend-error", "Clipboard ownership timed out"))?
        .map_err(|e| Failure::new("backend-error", e))?;
    if ready[0] != OWNERSHIP_READY {
        return Err(Failure::new(
            "backend-error",
            "Clipboard worker could not publish",
        ));
    }
    if let Ok(mut receipt) = effects.lock() {
        receipt.clipboard_changed = true;
    }
    Ok(Owner { _child: child })
}

pub fn worker() -> Result<()> {
    super::require_sway_session()?;
    let mut bytes = Vec::new();
    std::io::stdin()
        .take((MAX_REQUEST + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|e| Failure::new("backend-error", e))?;
    if bytes.len() > MAX_REQUEST || bytes.contains(&0) {
        return Err(Failure::new("invalid-request", "Invalid clipboard payload"));
    }
    use wl_clipboard_rs::{copy, paste};
    let marker = format!("application/x-farstep-{}", uuid::Uuid::new_v4());
    let offered_marker = marker.clone();
    let worker = std::thread::spawn(move || {
        let mut options = copy::Options::new();
        options.foreground(true);
        let prepared = options
            .prepare_copy_multi(vec![
                copy::MimeSource {
                    source: copy::Source::Bytes(bytes.into_boxed_slice()),
                    mime_type: copy::MimeType::Text,
                },
                copy::MimeSource {
                    source: copy::Source::Bytes(Box::new([])),
                    mime_type: copy::MimeType::Specific(offered_marker),
                },
            ])
            .map_err(|e| Failure::new("backend-error", e))?;
        prepared
            .serve()
            .map_err(|e| Failure::new("backend-error", e))
    });
    // Observe our unique MIME offer, never read the user's prior clipboard
    // contents
    let deadline = std::time::Instant::now() + OWNERSHIP_OBSERVATION_TIMEOUT;
    (|| {
        if paste::get_mime_types(paste::ClipboardType::Regular, paste::Seat::default())
            .is_ok_and(|types| types.contains(&marker))
        {
            Ok(())
        } else {
            Err(Failure::new(
                "backend-error",
                "Data-control ownership was not established",
            ))
        }
    })
    .retry(
        ConstantBuilder::default()
            .with_delay(OWNERSHIP_POLL_INTERVAL)
            .without_max_times(),
    )
    .when(|_| !worker.is_finished() && std::time::Instant::now() < deadline)
    .call()?;
    std::io::stdout()
        .write_all(&[OWNERSHIP_READY])
        .and_then(|()| std::io::stdout().flush())
        .map_err(|e| Failure::new("backend-error", e))?;
    worker
        .join()
        .map_err(|_| Failure::new("backend-error", "Clipboard serving worker failed"))?
}
