import {
  type CompiledTool,
  compileSchemaTool,
  type SchemaToolCompiler,
  type ToolResult,
} from "@ai/toolkit/tool/tool";
import type {
  AgentToolResult,
  ExtensionAPI,
  ExtensionContext,
  ToolDefinition,
} from "@oh-my-pi/pi-coding-agent";

export const compileTool: SchemaToolCompiler<
  ExtensionContext,
  AgentToolResult<unknown>
> = compileSchemaTool;

type ToolPresentation<D> = Omit<
  ToolDefinition<Record<string, unknown>, D>,
  keyof CompiledTool | "execute"
>;

export function registerCompiledTool<R extends ToolResult, D>(
  api: ExtensionAPI,
  ...registration:
    | [
        tool: CompiledTool<ExtensionContext, AgentToolResult<D>>,
        presentation?: ToolPresentation<D>,
      ]
    | [
        tool: CompiledTool<ExtensionContext, R>,
        presentation: ToolPresentation<D>,
        mapping:
          | ((result: R, context: ExtensionContext) => AgentToolResult<D>)
          | {
              // The underlying tool does not emit partial results
              complete(
                result: R,
                context: ExtensionContext,
              ): Promise<AgentToolResult<D>>;
            },
      ]
): void {
  if (registration.length === 3) {
    const [tool, presentation, mapping] = registration;
    registerInvocation(
      api,
      tool,
      presentation,
      (id, input, signal, onUpdate, context) => {
        const update =
          typeof mapping === "function" && onUpdate
            ? (result: R) => onUpdate(mapping(result, context))
            : undefined;
        return tool
          .execute(input, { id, signal, context, update })
          .then((result) =>
            typeof mapping === "function"
              ? mapping(result, context)
              : mapping.complete(result, context),
          );
      },
    );
    return;
  }
  const [tool, presentation = {}] = registration;
  registerInvocation(api, tool, presentation, (id, input, signal, update, context) =>
    tool.execute(input, { id, signal, update, context }),
  );
}

// The core executor owns parsing and cancellation
function registerInvocation<R extends ToolResult | AgentToolResult<unknown>, D>(
  api: ExtensionAPI,
  tool: CompiledTool<ExtensionContext, R>,
  presentation: ToolPresentation<D>,
  execute: ToolDefinition<Record<string, unknown>, D>["execute"],
): void {
  const { execute: _execute, executeEffect: _executeEffect, ...metadata } = tool;
  api.registerTool({
    ...metadata,
    ...presentation,
    parameters: { ...tool.parameters },
    execute,
  });
}
