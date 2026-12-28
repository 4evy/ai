use std::collections::HashMap;
use std::sync::atomic::Ordering;

use wayland_client::protocol::wl_keyboard;
use wayland_client::{Connection, Dispatch, QueueHandle};
use xkbcommon::xkb;

use super::super::keyboard;
use super::super::protocol::{Failure, Result};
use super::state::State;

#[derive(Default)]
pub(super) struct KeyboardMap {
    pub(super) layouts: Vec<HashMap<u32, u16>>,
    pub(super) identity: String,
    pub(super) group: usize,
    pub(super) failure: Option<Failure>,
}

impl Dispatch<wl_keyboard::WlKeyboard, ()> for State {
    fn event(
        state: &mut Self,
        keyboard: &wl_keyboard::WlKeyboard,
        event: wl_keyboard::Event,
        _: &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        if state.physical_keyboard.as_ref() != Some(keyboard) {
            return;
        }
        match event {
            wl_keyboard::Event::Keymap { format, fd, size } => {
                let layouts = if matches!(
                    format,
                    wayland_client::WEnum::Value(wl_keyboard::KeymapFormat::XkbV1)
                ) {
                    keyboard_layouts(fd, size)
                } else {
                    Err(Failure::new(
                        "missing-protocol",
                        "Unsupported Wayland keyboard keymap format",
                    ))
                };
                if layouts.as_ref().is_ok_and(|next| {
                    state
                        .keymap
                        .lock()
                        .is_ok_and(|map| map.failure.is_none() && map.identity == next.identity)
                }) {
                    return;
                }
                state.release();
                if let Ok(mut map) = state.keymap.lock() {
                    match layouts {
                        Ok(next) => {
                            map.layouts = next.layouts;
                            map.identity = next.identity;
                            map.failure = None;
                        }
                        Err(error) => {
                            map.layouts.clear();
                            map.failure = Some(error);
                        }
                    }
                }
                state.generation.fetch_add(1, Ordering::AcqRel);
            }
            wl_keyboard::Event::Modifiers { group, .. } => {
                let changed = state
                    .keymap
                    .lock()
                    .is_ok_and(|map| map.group != group as usize);
                if changed {
                    state.release();
                    if let Ok(mut map) = state.keymap.lock() {
                        map.group = group as usize;
                    }
                    state.generation.fetch_add(1, Ordering::AcqRel);
                }
            }
            _ => {}
        }
    }
}

fn keyboard_layouts(fd: std::os::fd::OwnedFd, size: u32) -> Result<KeyboardMap> {
    let map = keyboard::keymap(fd, size)?;
    let layouts = (0..map.num_layouts())
        .map(|layout| {
            let mut symbols = HashMap::<u32, u16>::new();
            map.key_for_each(|map, key| {
                let Ok(code) = u16::try_from(key.raw()) else {
                    return;
                };
                for symbol in (0..map.num_levels_for_key(key, layout))
                    .flat_map(|level| map.key_get_syms_by_level(key, layout, level))
                {
                    symbols
                        .entry(symbol.raw())
                        .and_modify(|current| *current = (*current).min(code))
                        .or_insert(code);
                }
            });
            symbols
        })
        .collect();
    Ok(KeyboardMap {
        layouts,
        identity: map.get_as_string(xkb::KEYMAP_FORMAT_TEXT_V1),
        ..Default::default()
    })
}
