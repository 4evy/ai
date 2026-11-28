import { formatDuration } from "@oh-my-pi/pi-utils";
import { workflowFailed } from "../output/workflow";
import type { RemoteJobDetails } from "../types";

export function completionSummary(details: RemoteJobDetails) {
  const meta: string[] = [];
  if (details.exitCode !== undefined) meta.push(`exit ${details.exitCode}`);
  if (details.wallTimeMs !== undefined) meta.push(formatDuration(details.wallTimeMs));
  const steps = details.workflow?.steps;
  if (details.completionOutputUnavailable) meta.push("output unavailable");
  else if (
    details.outputRange?.retentionGap ||
    steps?.some(
      ({ output }) =>
        output?.persistenceState === "truncated" ||
        output?.persistenceState === "failed",
    )
  )
    meta.push("output incomplete");
  else if (
    details.outputRange?.responseTruncated ||
    steps?.some(
      ({ output }) =>
        output?.previewState === "truncated" || output?.previewState === "omitted",
    )
  )
    meta.push("preview clipped");
  if (steps?.some(({ output }) => output?.parsingState === "invalid"))
    meta.push("output parse error");
  if (
    steps?.some(
      ({ readiness }) =>
        readiness?.state === "failed" || readiness?.state === "timed_out",
    )
  )
    meta.push("readiness failed");

  if (details.deadline?.deadlineTriggeredAt !== undefined)
    return { title: "Job timed out", phase: "error", meta } as const;
  if (details.workflow?.state === "cancelled")
    return { title: "Job cancelled", phase: "warning", meta } as const;
  if (details.remoteState === "unknown" || details.workflow?.state === "unknown")
    return { title: "Job outcome unknown", phase: "warning", meta } as const;
  if (
    details.executionOutcome === "failed" ||
    (details.exitCode !== undefined && details.exitCode !== 0) ||
    workflowFailed(details.workflow)
  )
    return { title: "Job failed", phase: "error", meta } as const;
  if (details.exitCode === 0 || details.workflow?.state === "succeeded")
    return { title: "Job succeeded", phase: "success", meta } as const;
  return { title: "Job outcome unknown", phase: "warning", meta } as const;
}
