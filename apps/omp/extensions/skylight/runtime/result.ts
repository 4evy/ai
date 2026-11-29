import { isRecord } from "@ai/values/value/value";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { AgentToolResult, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { buildMCPToolResult } from "@oh-my-pi/pi-coding-agent/mcp/tool-bridge";
import type { MCPToolDetails } from "@oh-my-pi/pi-coding-agent/tools/details/mcp";

const MCP_SERVER_NAME = "farstep-sky";

export async function present(
  result: Pick<
    CallToolResult,
    "content" | "isError" | "structuredContent" | "_meta"
  > & {
    details?: unknown;
  },
  sessionManager: ExtensionContext["sessionManager"],
  toolName: string,
): Promise<AgentToolResult<MCPToolDetails>> {
  const details = result.details ?? {};
  const native = await buildMCPToolResult(
    {
      ...(result.isError === undefined ? {} : { isError: result.isError }),
      ...(result.structuredContent === undefined
        ? {}
        : { structuredContent: result.structuredContent }),
      ...(result._meta === undefined ? {} : { _meta: result._meta }),
      // Normalize optional SDK fields without flattening native MCP content kinds
      content: result.content.map((item) => {
        if (item.type === "resource") {
          const { mimeType, ...resource } = item.resource;
          return {
            ...item,
            resource: { ...resource, ...(mimeType === undefined ? {} : { mimeType }) },
          };
        }
        if (item.type === "resource_link") {
          const { description, mimeType, title, ...link } = item;
          return {
            ...link,
            ...(description === undefined ? {} : { description }),
            ...(mimeType === undefined ? {} : { mimeType }),
            ...(title === undefined ? {} : { title }),
          };
        }
        return item;
      }),
    },
    sessionManager,
    MCP_SERVER_NAME,
    toolName,
  );
  return {
    ...native,
    details: {
      ...(isRecord(details) ? details : { value: details }),
      ...native.details,
      serverName: MCP_SERVER_NAME,
      mcpToolName: toolName,
    },
  };
}
