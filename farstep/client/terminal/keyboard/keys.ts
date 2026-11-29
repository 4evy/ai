import { Record as Records } from "effect";
import {
  KEY_MODIFIERS,
  STATIC_KEY_ALIASES,
  TERMINAL_KEY_DEFINITIONS,
  type TerminalKeyName,
} from "./data/keys";

export {
  KEY_MODIFIERS,
  TERMINAL_KEY_DEFINITIONS,
  type TerminalKeyDefinition,
  type TerminalKeyName,
} from "./data/keys";

export const UNSUPPORTED_LEGACY_MODIFIERS =
  KEY_MODIFIERS.super |
  KEY_MODIFIERS.hyper |
  KEY_MODIFIERS.capslock |
  KEY_MODIFIERS.numlock;

export const XTERM_MODIFIERS = {
  shift: KEY_MODIFIERS.shift,
  alt: KEY_MODIFIERS.alt,
  ctrl: KEY_MODIFIERS.ctrl,
  meta: 8,
} as const;
export function xtermModifiers(modifiers: number): number {
  return (
    (modifiers & (KEY_MODIFIERS.shift | KEY_MODIFIERS.alt | KEY_MODIFIERS.ctrl)) +
    (modifiers & KEY_MODIFIERS.meta ? XTERM_MODIFIERS.meta : 0)
  );
}

export const LEGACY_CONTROL_KEYS: ReadonlySet<number> = new Set([
  TERMINAL_KEY_DEFINITIONS.enter.code,
  TERMINAL_KEY_DEFINITIONS.escape.code,
  TERMINAL_KEY_DEFINITIONS.tab.code,
  TERMINAL_KEY_DEFINITIONS.backspace.code,
]);

const KEYPAD_PREFIXES = ["keypad", "numpad"] as const;
const keypadAliases: Record<string, TerminalKeyName> = {};
for (const name of Records.keys(TERMINAL_KEY_DEFINITIONS)) {
  if (!name.startsWith("kp")) continue;
  for (const prefix of KEYPAD_PREFIXES)
    keypadAliases[`${prefix}${name.slice(2)}`] = name;
}

export const TERMINAL_KEY_ALIASES = Object.assign(keypadAliases, STATIC_KEY_ALIASES);
