import { sanitizeStatusText } from "@oh-my-pi/pi-coding-agent/modes/view-model/chrome/shared";
import type { StatusLinePresentation } from "@oh-my-pi/pi-coding-agent/ui/status/presentation";
import { TRUNCATE_LENGTHS } from "@oh-my-pi/pi-coding-agent/utils/render-utils";
import { truncate } from "@oh-my-pi/pi-tui/text/width";
import type { TspSpan } from "@oh-my-pi/pi-wire";

const quotaView: NonNullable<StatusLinePresentation["usage"]> = (
  usage,
  resets,
  symbols,
  resetCountdown,
) => {
  const spans: TspSpan[] = [];
  const separate = () => {
    if (spans.length > 0) spans.push({ t: "   " });
  };
  const window = (
    label: string,
    percent: number,
    reset: number | undefined,
    unit: "m" | "h",
    floor = false,
  ) => {
    separate();
    // Provider values are used capacity, but this footer shows remaining capacity
    const remaining = floor ? Math.floor(100 - percent) : Math.round(100 - percent);
    spans.push(
      { t: `${label} `, s: "muted" },
      {
        t: `${remaining}%`,
        s: percent >= 80 ? "error" : percent >= 50 ? "warning" : "text",
      },
    );
    if (reset !== undefined) {
      spans.push({
        t: `${symbols.symbol("sep.dot")}${resetCountdown(reset, unit)}`,
        s: "muted",
      });
    }
  };
  if (usage.fiveHour)
    window("5h", usage.fiveHour.percent, usage.fiveHour.resetMinutes, "m");
  if (usage.daily) window("1d", usage.daily.percent, usage.daily.resetMinutes, "m");
  if (usage.sevenDay)
    window("Wk", usage.sevenDay.percent, usage.sevenDay.resetHours, "h");
  if (usage.monthly)
    window("mo", usage.monthly.percent, usage.monthly.resetHours, "h", true);
  if (resets) {
    separate();
    spans.push({ t: "Rs ", s: "muted" }, { t: `${resets.bankedCount}`, s: "text" });
    if (resets.redeemableCount !== resets.bankedCount) {
      spans.push({ t: ` (${resets.redeemableCount} usable)`, s: "muted" });
    }
    if (resets.expiryHours !== undefined) {
      const expiring = resets.expiring ? `${resets.expiring.count} ` : "";
      const color = resets.expiring
        ? resets.expiring.tier === "imminent"
          ? "error"
          : "warning"
        : resets.redeemableCount > 0
          ? "text"
          : "warning";
      spans.push({
        t: `${symbols.symbol("sep.dot")}${expiring}exp ${resetCountdown(resets.expiryHours, "h")}`,
        s: color,
      });
    } else if (resets.expired) {
      spans.push({ t: " expired", s: "error" });
    }
    if (resets.redeemableCount === 0 && resets.unavailableReason) {
      const reason = truncate(
        sanitizeStatusText(resets.unavailableReason),
        TRUNCATE_LENGTHS.SHORT,
      );
      if (reason) spans.push({ t: ` ${reason}`, s: "warning" });
    }
  }
  return spans.length > 0 ? { spans, look: { pieces: spans } } : null;
};

export const compactFooterSegments: Pick<
  StatusLinePresentation,
  "usage" | "compactContext" | "subagents"
> = {
  usage: quotaView,
  compactContext: true,
  subagents(count) {
    if (!count) return null;
    const spans = [{ t: `Agt ${count}`, s: "statusLineSubagents" }];
    return { spans, look: { pieces: spans } };
  },
};
