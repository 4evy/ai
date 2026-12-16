use std::io;
use std::pin::Pin;
use std::task::{Context, Poll, ready};

use tokio::io::{AsyncRead, AsyncWrite, ReadBuf};
use tokio_util::sync::{CancellationToken, DropGuard};

const REQUEST_LIMIT_ERROR: &str = "MCP request exceeds encoded byte limit";
const RESPONSE_LIMIT_ERROR: &str = "MCP response exceeds encoded byte limit";

// Keep SDK framing, compatibility parsing and protocol-error replies
// Its private writer has no encoder limits; inspection callbacks cannot fail
pub struct BoundedIo<T> {
    inner: T,
    count: usize,
    limit: usize,
    closed: DropGuard,
}

impl<T> BoundedIo<T> {
    pub fn new(inner: T, limit: usize, closed: CancellationToken) -> Self {
        Self {
            inner,
            count: 0,
            limit,
            closed: closed.drop_guard(),
        }
    }

    fn check_limit(&self, buffer: &[u8], message: &'static str) -> io::Result<()> {
        let mut remaining = self.limit - self.count;
        // Don't rescan a large response on every short write or pending poll
        if buffer.strip_suffix(b"\n").unwrap_or(buffer).len() <= remaining {
            return Ok(());
        }
        for line in buffer.split(|&byte| byte == b'\n') {
            if line.len() > remaining {
                self.closed.token().cancel();
                return Err(io::Error::new(io::ErrorKind::InvalidData, message));
            }
            remaining = self.limit;
        }
        Ok(())
    }

    fn advance(&mut self, transferred: &[u8]) {
        self.count = match transferred.iter().rposition(|&byte| byte == b'\n') {
            Some(last) => transferred.len() - last - 1,
            None => self.count + transferred.len(),
        };
    }
}

impl<T: AsyncRead + Unpin> AsyncRead for BoundedIo<T> {
    fn poll_read(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buffer: &mut ReadBuf<'_>,
    ) -> Poll<io::Result<()>> {
        let before = buffer.filled().len();
        ready!(Pin::new(&mut self.inner).poll_read(cx, buffer))
            .inspect_err(|_| self.closed.token().cancel())?;
        let read = &buffer.filled()[before..];
        if read.is_empty() && buffer.remaining() != 0 {
            self.closed.token().cancel();
        }
        if let Err(error) = self.check_limit(read, REQUEST_LIMIT_ERROR) {
            // AsyncRead must leave the filled length unchanged on error
            buffer.set_filled(before);
            return Poll::Ready(Err(error));
        }
        self.advance(read);
        Poll::Ready(Ok(()))
    }
}

impl<T: AsyncWrite + Unpin> AsyncWrite for BoundedIo<T> {
    fn poll_write(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buffer: &[u8],
    ) -> Poll<io::Result<usize>> {
        self.check_limit(buffer, RESPONSE_LIMIT_ERROR)?;
        let written = ready!(Pin::new(&mut self.inner).poll_write(cx, buffer))
            .inspect_err(|_| self.closed.token().cancel())?;
        self.advance(&buffer[..written]);
        Poll::Ready(Ok(written))
    }

    fn poll_flush(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        Pin::new(&mut self.inner)
            .poll_flush(cx)
            .map(|result| result.inspect_err(|_| self.closed.token().cancel()))
    }

    fn poll_shutdown(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        Pin::new(&mut self.inner)
            .poll_shutdown(cx)
            .map(|result| result.inspect_err(|_| self.closed.token().cancel()))
    }
}
