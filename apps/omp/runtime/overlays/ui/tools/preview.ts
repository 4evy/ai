import { expandHint } from "@oh-my-pi/pi-coding-agent/ui/styles/tools/frame";
import { truncate, visibleWidth, wrap } from "@oh-my-pi/pi-tui/text/width";
import type { Theme } from "@oh-my-pi/pi-tui/theme/contract";

export function moreLines(count: number): string {
  return `… ${count} more ${count === 1 ? "line" : "lines"}`;
}

/** Wrap and bound a source preview; a minified line cannot fill the viewport */
export function sourcePreview(
  theme: Theme,
  lines: readonly string[],
  limit: number,
  width: number,
  tail: boolean,
  hidden = 0,
  pad = "",
): string[] {
  const { rows: shown, skipped: clipped } = visualWindow(
    lines,
    limit,
    width,
    !tail,
    false,
  );
  if (clipped || hidden > 0) {
    const label = clipped
      ? tail
        ? "Earlier source"
        : "More source"
      : tail
        ? `… ${hidden} earlier ${hidden === 1 ? "line" : "lines"}`
        : moreLines(hidden);
    const marker = truncate(
      `${theme.fg("dim", pad + label)} ${expandHint(theme)}`,
      Math.max(1, width),
    );
    if (tail) shown.unshift(marker);
    else shown.push(marker);
  }
  return shown;
}

/** Count wrapped rows while retaining only the requested preview edge */
export function visualWindow(
  lines: readonly string[],
  limit: number,
  width: number,
  head = false,
  countHidden = true,
): { rows: string[]; skipped: number } {
  width = Math.max(1, width);
  limit = Math.max(0, Math.floor(limit));
  const rows: string[] = [];
  let skipped = 0;
  // Start at the requested edge so source previews can stop at first overflow
  for (let i = 0; i < lines.length; i++) {
    const remaining = limit - rows.length;
    if (!remaining && !countHidden) {
      skipped++;
      break;
    }
    const line = lines[head ? i : lines.length - 1 - i] ?? "";
    // Like frame.tailRows, avoid allocating wrapped rows just to count them
    if (!remaining && !line.includes("\n") && visibleWidth(line) <= width) {
      skipped++;
      continue;
    }
    // A minified source line only needs a prefix plus one row of lookahead.
    // If wrapping consumed whitespace instead, the prefix may not be enough
    const budget = (remaining + 1) * width;
    const prefix =
      head && !countHidden && line.length > budget ? truncate(line, budget, "") : line;
    let wrapped = wrap(prefix, width);
    if (prefix !== line && wrapped.length <= remaining) wrapped = wrap(line, width);
    const take = Math.min(wrapped.length, remaining);
    for (let j = 0; j < take; j++)
      rows.push(wrapped[head ? j : wrapped.length - 1 - j] ?? "");
    skipped += wrapped.length - take;
  }
  if (!head) rows.reverse();
  return { rows, skipped };
}
