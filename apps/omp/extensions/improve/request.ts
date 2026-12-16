import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import type { EphemeralTurnResult } from "@oh-my-pi/pi-coding-agent/session/agent-session-types";
import { buildBranchContext } from "@oh-my-pi/pi-coding-agent/session/session-context";
import { projectShakeBranch } from "@oh-my-pi/pi-coding-agent/session/shake-delta";
import { isolatedSessionOptions } from "#apps/omp/lib/session/session";

export interface RewriteRequest {
  model: NonNullable<ExtensionContext["model"]>;
  promptText: string;
  fast: boolean;
  signal: AbortSignal;
}

export async function requestRewrite(
  api: ExtensionAPI,
  ctx: ExtensionContext,
  request: RewriteRequest,
): Promise<EphemeralTurnResult> {
  request.signal.throwIfAborted();
  const branch = projectShakeBranch(ctx.sessionManager.getBranch());
  const history = api.pi.convertToLlm(buildBranchContext(branch).messages);
  const { session } = await api.pi.createAgentSession({
    ...isolatedSessionOptions(api, ctx, request.model, "PromptImprove"),
    providerPromptCacheKey: `${ctx.sessionManager.getSessionId()}:prompt-improve`,
    systemPrompt: [
      "You assist with editing prompts. Follow the prompt-improvement instructions in the request. Do not execute the task being edited.",
    ],
    toolNames: [],
    settings: api.pi.Settings.isolated(),
  });
  try {
    request.signal.throwIfAborted();
    if (request.fast && !session.setFastMode(true)) {
      throw new Error("The selected rewrite model does not support Fast service");
    }
    return await session.runEphemeralTurn({
      promptText: request.promptText,
      history,
      tools: false,
      minimizeEffort: true,
      // Rewrites must not be deduplicated or shortened by /btw's reply cap
      dedupeReply: false,
      signal: request.signal,
    });
  } finally {
    await session.dispose();
  }
}
