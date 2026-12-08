import type {
  StatusFacts,
  StatusQuota,
} from "@oh-my-pi/pi-coding-agent/ui/status/facts";
import type { SegView } from "@oh-my-pi/pi-coding-agent/ui/status/segments";
import type { SymbolSet } from "@oh-my-pi/pi-tui/theme/contract";

/** Optional presentation policy, leaving accounting and layout with the host */
export interface StatusLinePresentation {
  thinkingLevelLabel?: (level: string) => string;
  subscriptionAsDollars?: boolean;
  subagentCostMinWidth?: number;
  usage?: (
    quota: StatusQuota,
    resets: StatusQuota["resetCredits"],
    symbols: SymbolSet,
    formatReset: (value: number, unit: "m" | "h") => string,
  ) => SegView | null;
  context?: (facts: StatusFacts, symbols: SymbolSet, accent?: string) => SegView;
  subagents?: (count: number) => SegView | null;
}

let presentation: StatusLinePresentation | undefined;

export function setStatusLinePresentation(
  policy: StatusLinePresentation | undefined,
): void {
  presentation = policy;
}

export function getStatusLinePresentation(): StatusLinePresentation | undefined {
  return presentation;
}
