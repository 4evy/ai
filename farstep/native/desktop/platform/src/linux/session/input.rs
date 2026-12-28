use super::super::protocol::*;
use super::super::{direct, keyboard};
use super::Session;

impl Session {
    fn direct_input(&self) -> Result<&direct::Direct> {
        self.portal.input.as_ref().ok_or_else(|| {
            Failure::new(
                "authorization-required",
                "Capture-only session has no input authorization",
            )
        })
    }

    async fn submit_input(&mut self, command: direct::Command) -> Result<()> {
        self.submitted = true;
        self.direct_input()?.send(command).await
    }

    pub(super) async fn motion(&mut self, point: &Point) -> Result<()> {
        let (x, y) = self.point(point)?;
        self.submit_input(direct::Command::Motion(x, y)).await
    }

    pub(super) async fn button(&mut self, code: u32, pressed: bool) -> Result<()> {
        self.ensure_live()?;
        if self.invalidated() {
            return Err(Failure::new(
                "stale-frame",
                "Frame or geometry generation is stale",
            ));
        }
        self.submit_input(direct::Command::Button(code, pressed))
            .await
    }

    pub(super) async fn key(&mut self, code: u32, pressed: bool) -> Result<()> {
        self.ensure_live()?;
        self.submit_input(direct::Command::Key(code, pressed)).await
    }

    pub(super) async fn scroll(&mut self, x: f64, y: f64) -> Result<()> {
        self.ensure_live()?;
        if self.invalidated() {
            return Err(Failure::new(
                "stale-frame",
                "Frame or geometry generation is stale",
            ));
        }
        self.submit_input(direct::Command::Scroll(x, y)).await
    }

    pub(super) fn keys(&self, chord: Option<&str>) -> Result<Vec<u32>> {
        let symbols = keyboard::chord_symbols(chord)?;
        if symbols.is_empty() {
            return Ok(symbols);
        }
        self.direct_input()?.resolve(&symbols)
    }

    pub async fn release_input(&mut self) {
        self.drag = None;
        if let Some(direct) = &self.portal.input {
            let _ = direct.send(direct::Command::Release).await;
        }
    }
}
