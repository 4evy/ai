import type { AgentToolResult, ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import type { CoordinationResult } from "farstep/protocol/coordination";
import { remoteDefinitions } from "farstep/remote/remote";
import { superChat } from "#apps/omp/lib/presentation/super/chat";
import { compileTool, registerCompiledTool } from "#apps/omp/lib/schema/tool";
import type { Connections } from "../connections/state";
import type { RemoteJobs } from "../jobs/jobs";
import { farstepPresentation } from "./presentation";

function inboxDisplay(result: CoordinationResult): string {
  const notes = result.notes ?? [];
  const lines = [
    `Coordination inbox · ${notes.length} ${notes.length === 1 ? "entry" : "entries"}`,
  ];
  if (result.pagination?.hasMore)
    lines.push(`More entries · next cursor ${result.pagination.nextCursor}`);
  for (const note of notes) {
    lines.push(
      "",
      `${note.kind === "handoff" ? "Handoff" : "Note"} from ${note.actor} · ${new Date(note.createdAt).toISOString()}`,
      note.body,
      `Note ID: ${note.id} · Thread: ${note.thread}${note.work ? ` · Work: ${note.work}` : ""}`,
    );
    if (note.acknowledgedAt !== undefined)
      lines.push(`Acknowledged ${new Date(note.acknowledgedAt).toISOString()}`);
  }
  return lines.join("\n");
}

export function registerCoordinationTool(
  api: ExtensionAPI,
  { execution }: Connections,
  jobs: RemoteJobs,
): void {
  registerCompiledTool(
    api,
    compileTool({
      ...remoteDefinitions.coordination,
      async execute(
        input,
        { signal, context: ctx },
      ): Promise<AgentToolResult<unknown>> {
        const connection = await execution(input.target, ctx.cwd);
        const result = await jobs.coordination(connection, input.request, ctx, signal);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          details:
            input.request.action === "inbox" && superChat(ctx)
              ? { ...result, rpcDisplay: inboxDisplay(result) }
              : result,
        };
      },
    }),
    farstepPresentation("Coordination"),
  );
}
