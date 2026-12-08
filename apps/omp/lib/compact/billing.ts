import type { StatusLinePresentation } from "@oh-my-pi/pi-coding-agent/ui/status/presentation";
import { compactFooterSegments } from "./footer";

function thinkingLevelLabel(level: string): string {
  switch (level) {
    case "minimal":
      return "min";
    case "low":
      return "lo";
    case "medium":
      return "med";
    case "high":
      return "hi";
    case "xhigh":
      return "xhi";
    default:
      return level;
  }
}

export const compactStatusLine: StatusLinePresentation = {
  thinkingLevelLabel,
  subscriptionAsDollars: true,
  subagentCostMinWidth: 100,
  ...compactFooterSegments,
};
