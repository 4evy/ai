import { ThinkingLevel } from "@oh-my-pi/pi-agent-core";
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import type { CreateAgentSessionOptions } from "@oh-my-pi/pi-coding-agent/sdk";

// Share provider access, never the chat's identity, history or tool discovery
export function isolatedSessionOptions(
  api: ExtensionAPI,
  ctx: ExtensionContext,
  model: NonNullable<ExtensionContext["model"]>,
  parentTaskPrefix: string,
) {
  return {
    cwd: ctx.cwd,
    authStorage: ctx.modelRegistry.authStorage,
    modelRegistry: ctx.modelRegistry,
    credentialSourceSessionId: ctx.sessionManager.getSessionId(),
    model,
    thinkingLevel: ThinkingLevel.Low,
    // Explicit Standard overrides both parent and provider Fast defaults
    resolveServiceTierByFamily: () => ({ openai: "default" }),
    cacheWarming: "off",
    disableExtensionDiscovery: true,
    skills: [],
    rules: [],
    noContextFiles: true,
    promptTemplates: [],
    slashCommands: [],
    enableMCP: false,
    enableLsp: false,
    enableIrc: false,
    skipPythonPreflight: true,
    restrictToolNames: true,
    bindProcessState: false,
    parentTaskPrefix,
    agentRegistry: new api.pi.AgentRegistry(),
    sessionManager: api.pi.SessionManager.inMemory(ctx.cwd),
    autoTitle: false,
  } satisfies CreateAgentSessionOptions;
}

export function onSessionChange(api: ExtensionAPI, reset: () => void | Promise<void>) {
  api.on("session_switch", reset);
  api.on("session_branch", reset);
  api.on("session_tree", reset);
  api.on("session_shutdown", reset);
}
