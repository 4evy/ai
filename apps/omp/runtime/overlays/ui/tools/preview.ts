import { expandHint } from "@oh-my-pi/pi-coding-agent/ui/styles/tools/frame";
import { truncate, wrap } from "@oh-my-pi/pi-tui/text/width";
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
  width = Math.max(1, width);
  const shown: string[] = [];
  let clipped = false;
  for (let i = 0; i < lines.length; i++) {
    const row = lines[tail ? lines.length - i - 1 : i] ?? "";
    const available = limit - shown.length;
    if (available <= 0) {
      clipped = true;
      break;
    }
    const wrapped = row ? wrap(row, width) : [""];
    clipped ||= wrapped.length > available;
    if (tail) {
      for (
        let j = wrapped.length - 1;
        j >= Math.max(0, wrapped.length - available);
        j--
      ) {
        shown.push(wrapped[j] ?? "");
      }
    } else {
      for (let j = 0; j < Math.min(wrapped.length, available); j++)
        shown.push(wrapped[j] ?? "");
    }
    if (clipped) break;
  }
  if (tail) shown.reverse();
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
      width,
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
): { rows: string[]; skipped: number } {
  const rows: string[] = [];
  let count = 0;
  for (const line of lines) {
    const wrapped = wrap(line, Math.max(1, width));
    for (const row of wrapped.length > 0 ? wrapped : [""]) {
      if (limit > 0 && (!head || count < limit)) rows[count % limit] = row;
      count++;
    }
  }
  if (head || count <= limit || limit <= 0)
    return { rows, skipped: Math.max(0, count - limit) };
  const at = count % limit;
  return {
    rows: at ? [...rows.slice(at), ...rows.slice(0, at)] : rows,
    skipped: count - limit,
  };
}
