use enigo::Key;
use farstep_protocol::{Failure, Result};

#[path = "data/keys.rs"]
mod keys;

use keys::NAMED_KEYS;

pub(super) fn chord(text: &str) -> Result<Vec<Key>> {
    text.split('+')
        .map(|name| {
            if let Some((_, key)) = NAMED_KEYS
                .iter()
                .find(|(aliases, _)| aliases.iter().any(|alias| alias.eq_ignore_ascii_case(name)))
            {
                return Ok(*key);
            }
            let character = name
                .parse::<char>()
                .map_err(|_| Failure::new("invalid-request", format!("Unknown key: {name}")))?;
            #[cfg(target_os = "windows")]
            if character.is_ascii_alphanumeric() {
                return Ok(Key::Other(u32::from(character.to_ascii_uppercase())));
            }
            Ok(Key::Unicode(character))
        })
        .collect()
}
