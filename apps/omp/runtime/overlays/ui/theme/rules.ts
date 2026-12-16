import { type Accessor, signal } from "@oh-my-pi/pi-tui/reactive";
import type { ColorDepth } from "@oh-my-pi/pi-tui/theme/color";
import type { ThemeJson } from "@oh-my-pi/pi-tui/theme/schema";

export type ThemeRulePolicy = (
  source: Readonly<ThemeJson>,
  depth: ColorDepth,
  glyph: string,
  width: number,
  offset: number,
  totalWidth: number,
) => string | undefined;

const renderer = signal<ThemeRulePolicy | undefined>(undefined);

export const getThemeRulePolicy: Accessor<ThemeRulePolicy | undefined> = renderer;

/** Repaint previously mounted chrome when the extension loads or reloads */
export function setThemeRulePolicy(policy: ThemeRulePolicy | undefined): void {
  renderer.set(policy);
}
