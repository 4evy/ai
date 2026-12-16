use std::time::Duration;

use farstep_protocol::{MAX_REQUEST, Result};
use serde_json::Value;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::unix::pipe::{Receiver, Sender};

use super::prerequisite;
use crate::native::failure;

const DEVTOOLS_TIMEOUT: Duration = Duration::from_secs(10);

#[derive(serde::Serialize)]
struct Request<'a> {
    id: u64,
    method: &'a str,
    params: Value,
}

pub(super) struct DevTools {
    read: BufReader<Receiver>,
    write: Sender,
    sequence: u64,
}

impl DevTools {
    pub(super) fn new(read: Receiver, write: Sender) -> Self {
        Self {
            read: BufReader::new(read),
            write,
            sequence: 0,
        }
    }

    pub(super) async fn call(&mut self, method: &str, params: Value) -> Result<Value> {
        self.sequence += 1;
        let id = self.sequence;
        tokio::time::timeout(DEVTOOLS_TIMEOUT, async {
            let mut frame = serde_json::to_vec(&Request { id, method, params }).map_err(failure)?;
            frame.push(0);
            self.write.write_all(&frame).await.map_err(failure)?;
            loop {
                frame.clear();
                let length = (&mut self.read)
                    .take(MAX_REQUEST as u64 + 1)
                    .read_until(0, &mut frame)
                    .await
                    .map_err(failure)?;
                if length == 0 || length > MAX_REQUEST || frame.pop() != Some(0) {
                    return Err(prerequisite(
                        "Browser DevTools pipe closed or exceeded its limit",
                    ));
                }
                let mut response: Value = serde_json::from_slice(&frame).map_err(failure)?;
                if response["id"] != id {
                    continue;
                }
                if let Some(error) = response.get("error") {
                    return Err(prerequisite(error));
                }
                // Move nested JSON while retaining null for absent results
                return Ok(response.get_mut("result").map_or(Value::Null, Value::take));
            }
        })
        .await
        .map_err(|_| prerequisite(format!("Timed out waiting for the owned browser: {method}")))?
    }
}
