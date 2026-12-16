import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { asRecord } from "@oh-my-pi/pi-utils/type-guards";
import { superChat } from "#apps/omp/lib/presentation/super/chat";

export default function mcp(api: ExtensionAPI) {
  const parameters = api.arktype({
    action: "'status' | 'start' | 'stop' | 'restart'",
    "server?": api
      .arktype("string > 0")
      .describe("Configured server name, required except for listing status"),
    "+": "reject",
  });

  api.registerTool({
    name: "mcp",
    label: "MCP",
    loadMode: "essential",
    description:
      "Manage configured MCP servers. status lists server state and startup/shutdown policies without starting servers. Explicitly start manual servers before using their native tools, then stop them when done. start and restart wait for the actual tools/list handshake and refresh the native tool catalog. Accepted lifecycle changes finish even if the call is cancelled. Servers with shutdown agent_end also stop when the assistant finishes.",
    parameters,
    approval: (args) => (asRecord(args)?.action === "status" ? "read" : "exec"),
    async execute(_toolCallId, { action, server }, signal, _onUpdate, context) {
      const manager = context.mcpManager;
      if (!manager) throw new Error("MCP is disabled for this session");
      signal?.throwIfAborted();
      if (action !== "status") {
        if (!server) throw new Error(`mcp ${action} requires a server name`);
        // The manager owns serialized lifecycle changes and has no call signal
        // Await the actual outcome rather than hiding a completed mutation
        await manager.controlServer(server, action);
      }
      const selected = server ? manager.describeServer(server) : undefined;
      if (server && !selected) throw new Error(`Unknown MCP server: ${server}`);
      const servers = (selected ? [selected] : manager.listServers()).map(
        ({ name, enabled, status, startup, shutdown, tools, error }) => ({
          name,
          enabled: enabled !== false,
          status,
          error,
          startup: startup ?? "auto",
          shutdown: shutdown ?? "session",
          tools,
        }),
      );
      return {
        content: [{ type: "text", text: JSON.stringify({ servers }) }],
        details: superChat(context)
          ? {
              servers,
              rpcDisplay: servers.length
                ? servers
                    .map(({ name, enabled, status, startup, shutdown, tools, error }) =>
                      [
                        `${name} · ${enabled ? status : `disabled (${status})`}`,
                        ...(error ? [`  Last error: ${error}`] : []),
                        `  Startup: ${startup === "auto" ? "automatic" : "manual"} · Stop: ${shutdown === "agent_end" ? "after agent finishes" : "when session closes"}`,
                        `  Tools (${tools.length}): ${tools.join(", ") || "none"}`,
                      ].join("\n"),
                    )
                    .join("\n\n")
                : "No MCP servers configured",
            }
          : { servers },
      };
    },
  });
}
