import { expandHint } from "@oh-my-pi/pi-coding-agent/ui/styles/tools/frame";
import { setJsonTreeRootKeyColor } from "@oh-my-pi/pi-coding-agent/ui/styles/tools/json-tree";
import {
  type ShellRendererPolicy,
  setShellRendererPolicy,
} from "@oh-my-pi/pi-coding-agent/ui/tools/bash";
import type { EvalRendererOptions } from "@oh-my-pi/pi-coding-agent/ui/tools/eval";

export const compactEvalPresentation: EvalRendererOptions = {
  previewLines: 6,
  codeMaxLines: 2,
  codeTail: false,
  expandErrors: true,
  structuredHead: true,
  outputDisclosure: (_hidden, theme) =>
    `${theme.fg("dim", "More output")} ${expandHint(theme)}`,
};

const shellStateLabels = {
  queued: "Queued",
  running: "Running",
  background: "Background",
  "timed-out": "Timed out",
  failed: "Failed",
  cancelled: "Cancelled",
  done: "Done",
} as const;

const compactShellPresentation: ShellRendererPolicy = {
  previewLines: 6,
  codeMaxLines: 2,
  shellPreviewLines: false,
  showTimeout: (expanded) => expanded,
  serviceFacts(service, expanded) {
    if (!expanded)
      return [
        service.timedOut ? `${service.state} (readiness timed out)` : service.state,
      ];
    const parts = [
      `Service: ${service.name}`,
      `State: ${service.state}`,
      `Ready: ${service.ready ? "yes" : service.timedOut ? "timed out" : "no"}`,
    ];
    if (service.pid !== undefined) parts.push(`PID: ${service.pid}`);
    return parts;
  },
  stateLabel: (state) => shellStateLabels[state],
};

/** Factories created before extension startup read the shared policies on use */
export function installCompactRendererPolicies(): void {
  setShellRendererPolicy(compactShellPresentation);
  setJsonTreeRootKeyColor("toolOutput");
}
