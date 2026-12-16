import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { isRecord } from "@oh-my-pi/pi-utils/type-guards";
import { remoteDefinitions } from "farstep/remote/remote";
import { shellArguments } from "farstep/remote/tools/shell";
import { compileTool, registerCompiledTool } from "#apps/omp/lib/schema/tool";
import type { Connections } from "../connections/state";
import type { RemoteJobs } from "../jobs/jobs";
import { jobPresentation } from "../jobs/presentation";
import { presentJobResult } from "../jobs/render";
import type { Result } from "../jobs/types";

function operationTitle(args: unknown, fallback: string): string {
  const input = isRecord(args) ? args : undefined;
  const name =
    typeof input?.name === "string" && input.name.trim() ? input.name.trim() : fallback;
  const target =
    typeof input?.target === "string" && input.target !== "local"
      ? `SSH · ${input.target}`
      : "Local";
  return `${name} · ${target}`;
}

function batchPreview(input: unknown): string | undefined {
  if (!isRecord(input) || !Array.isArray(input.steps)) return undefined;
  const concurrency = typeof input.concurrency === "number" ? input.concurrency : 1;
  const onFailure = typeof input.onFailure === "string" ? input.onFailure : "drain";
  return [
    "# Batch plan: separate jobs managed as dependency steps",
    `# concurrency: ${concurrency}; onFailure: ${onFailure}`,
    ...input.steps.flatMap((step, index) => {
      if (!isRecord(step)) return [`# Step ${index + 1}`];
      const id = "id" in step ? JSON.stringify(step.id) : String(index + 1);
      const dependencies = "dependsOn" in step ? JSON.stringify(step.dependsOn) : "[]";
      return [
        `# Step ${id}; dependsOn ${dependencies}`,
        shellArguments.resolveCommand(step) ?? "(command pending)",
      ];
    }),
  ].join("\n");
}

export function registerJobTools(
  api: ExtensionAPI,
  { execution }: Connections,
  jobs: RemoteJobs,
) {
  registerCompiledTool(
    api,
    compileTool({
      ...remoteDefinitions.run,
      // Avoid a device JSON-string envelope around command source
      loadMode: "essential",
      async execute(args, { signal, update: onUpdate, context: ctx }): Promise<Result> {
        const target = await execution(args.target ?? "local", ctx.cwd);
        return jobs.run(target, args, ctx, signal, onUpdate);
      },
    }),
    jobPresentation({
      header: true,
      command: shellArguments.resolveCommand,
      cwd: shellArguments.resolveCwd,
      title: (args) => operationTitle(args, "Run"),
    }),
    presentJobResult,
  );
  registerCompiledTool(
    api,
    compileTool({
      ...remoteDefinitions.batch,
      loadMode: "essential",
      async execute(args, { signal, update: onUpdate, context: ctx }): Promise<Result> {
        const target = await execution(args.target ?? "local", ctx.cwd);
        return jobs.batch(target, args, ctx, signal, onUpdate);
      },
    }),
    jobPresentation({
      header: true,
      command: batchPreview,
      cwd: shellArguments.resolveCwd,
      title: (args) => operationTitle(args, "Batch plan"),
    }),
    presentJobResult,
  );
  registerCompiledTool(
    api,
    compileTool({
      ...remoteDefinitions.job,
      async execute(input, { signal, context: ctx }): Promise<Result> {
        return presentJobResult(
          await jobs.control(input, ctx, signal),
          ctx,
          input.step !== undefined,
        );
      },
    }),
    jobPresentation(),
  );
}
