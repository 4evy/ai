import type { StatusQuota } from "@oh-my-pi/pi-coding-agent/ui/status/facts";
import type { SegView } from "@oh-my-pi/pi-coding-agent/ui/status/segments";
import { type Accessor, signal } from "@oh-my-pi/pi-tui";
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
  compactContext?: boolean;
  subagents?: (count: number) => SegView | null;
}

const presentation = signal<StatusLinePresentation | undefined>(undefined);

export const getStatusLinePresentation: Accessor<StatusLinePresentation | undefined> =
  presentation;

export function setStatusLinePresentation(
  policy: StatusLinePresentation | undefined,
): void {
  presentation.set(policy);
}
