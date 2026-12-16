import { truncateHeadBytes } from "@oh-my-pi/pi-coding-agent/tools/streaming-output";
import { sanitizeText } from "@oh-my-pi/pi-utils";
import type { WorkflowResult } from "farstep/protocol/workflow/workflow";
import { REMOTE_TOOLS } from "farstep/remote/tools/names";
import type { JobRecord } from "../types";

const MAX_INLINE_REASON_BYTES = 120;
const MAX_WORKFLOW_TEXT_BYTES = 64 * 1024;
const PREVIEW_NOTICE_RESERVE_BYTES = 512;

function inlineReason(
  reason: string | undefined,
): { text: string; limited: boolean } | undefined {
  if (reason === undefined) return undefined;
  const text = sanitizeText(reason);
  const head = truncateHeadBytes(text, MAX_INLINE_REASON_BYTES).text;
  if (head === text) return { text, limited: false };
  // Match TextDecoder's leading BOM removal only on clipped reasons
  return { text: `${head.replace(/^\uFEFF/u, "")}…`, limited: true };
}

export function workflowText(
  workflow: WorkflowResult,
  job: Pick<JobRecord, "name" | "connectionId">,
): string {
  const steps = workflow.steps.map((step) => {
    const reason = inlineReason(step.reason);
    const readinessReason = inlineReason(step.readiness?.reason);
    return {
      id: step.id,
      recovery: {
        tool: REMOTE_TOOLS.job,
        arguments: { action: "status", job: job.name, step: step.id },
      },
      dependsOn: step.dependsOn.length ? step.dependsOn : undefined,
      state: step.state,
      exitCode: step.exitCode,
      pid: step.pid,
      startedAt: step.startedAt,
      finishedAt: step.finishedAt,
      reason: reason?.text,
      reasonTruncated: reason?.limited || undefined,
      readiness: step.readiness
        ? {
            ...step.readiness,
            reason: readinessReason?.text,
            reasonTruncated: readinessReason?.limited || undefined,
          }
        : undefined,
      output: step.output
        ? {
            format: step.output.format,
            state: step.output.state,
            previewState: step.output.previewState,
            persistenceState: step.output.persistenceState,
            parsingState: step.output.parsingState,
          }
        : undefined,
    };
  });
  const metadata = {
    ...workflow,
    persistenceState:
      workflow.observation?.source === "journal" ? "durable" : "unknown",
    steps,
  };
  const recovery = (step: (typeof workflow.steps)[number]) => ({
    inspect: {
      tool: REMOTE_TOOLS.job,
      arguments: { action: "status", job: job.name, step: step.id },
    },
    artifacts: (["stdout", "stderr"] as const).flatMap((stream) => {
      const artifact = step.output?.[stream];
      return artifact
        ? [
            {
              stream,
              completeness: artifact.truncated
                ? "truncated"
                : step.output?.persistenceState === "complete"
                  ? "complete"
                  : "unknown",
              retainedBytes: artifact.retainedBytes,
              read: {
                tool: REMOTE_TOOLS.read,
                arguments: { connection: job.connectionId, path: artifact.path },
              },
            },
          ]
        : [];
    }),
  });
  let header = JSON.stringify({ workflow: metadata });
  let headerBytes = Buffer.byteLength(header);
  if (headerBytes > MAX_WORKFLOW_TEXT_BYTES / 2) {
    header = JSON.stringify({
      workflow: {
        ...metadata,
        stepDetailsOmitted: true,
        steps: steps.map((step) => ({
          id: step.id,
          recovery: step.recovery,
          state: step.state,
          exitCode: step.exitCode,
        })),
      },
    });
    headerBytes = Buffer.byteLength(header);
  }
  const lines = [header];
  let remaining = MAX_WORKFLOW_TEXT_BYTES - headerBytes - PREVIEW_NOTICE_RESERVE_BYTES;
  let omittedOutputs = 0;
  for (const step of workflow.steps) {
    if (!step.output) continue;
    // Parsed stdout is authoritative, but failed parsing must retain its raw preview
    const output =
      step.output.value !== undefined || step.output.records !== undefined
        ? { ...step.output, stdoutText: undefined }
        : step.output;
    const recover = recovery(step);
    let text = JSON.stringify({ step: step.id, output, recovery: recover });
    let bytes = Buffer.byteLength(text) + 1;
    if (bytes > remaining) {
      omittedOutputs++;
      text = JSON.stringify({
        step: step.id,
        output: {
          ...output,
          stdoutText: undefined,
          stderrText: undefined,
          value: undefined,
          records: undefined,
          error: inlineReason(output.error)?.text,
          inlineOmitted: true,
          previewState: "omitted",
        },
        recovery: recover,
      });
      bytes = Buffer.byteLength(text) + 1;
      if (bytes > remaining) continue;
    }
    lines.push(text);
    remaining -= bytes;
  }
  if (omittedOutputs)
    lines.push(
      JSON.stringify({
        workflowPreview: {
          inlineOmitted: true,
          omittedOutputs,
          maxBytes: MAX_WORKFLOW_TEXT_BYTES,
          recovery: {
            tool: REMOTE_TOOLS.job,
            arguments: { action: "status", job: job.name },
          },
        },
      }),
    );
  return lines.join("\n");
}

export function workflowFailed(workflow: WorkflowResult | undefined): boolean {
  return (
    workflow?.state === "failed" ||
    workflow?.state === "unknown" ||
    workflow?.steps.some(
      (step) =>
        step.state === "failed" ||
        step.state === "unknown" ||
        step.readiness?.state === "failed" ||
        step.readiness?.state === "timed_out",
    ) === true
  );
}
