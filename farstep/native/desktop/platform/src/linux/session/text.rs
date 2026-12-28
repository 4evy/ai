use super::super::clipboard;
use super::super::protocol::*;
use super::Session;

impl Session {
    pub(super) async fn text(&mut self, input: TypeText) -> Result<Receipt> {
        let mut receipt = Receipt::default();
        if input.text.is_empty() {
            return Ok(receipt);
        }
        let keys = self.keys(Some(input.paste_key.as_deref().unwrap_or("Ctrl+v")))?;
        let effects = self
            .last_receipt
            .as_deref()
            .ok_or_else(|| Failure::new("backend-error", "Text effect receipt missing"))?;
        let owner = clipboard::publish(&self.portal, &input.text, effects).await?;
        receipt.mechanism = clipboard::BACKEND;
        receipt.clipboard_changed = true;
        receipt.partial = true;
        self.set_receipt(&receipt);
        self.clipboard = Some(owner);
        let submitted = async {
            for key in &keys {
                self.key(*key, true).await?;
            }
            for key in keys.iter().rev() {
                self.key(*key, false).await?;
            }
            Ok::<(), Failure>(())
        }
        .await;
        if let Err(mut error) = submitted {
            receipt.partial = true;
            error.receipt = Some(receipt);
            return Err(error);
        }
        receipt.submitted_bytes = input.text.len();
        receipt.partial = false;
        self.set_receipt(&receipt);
        Ok(receipt)
    }
}
