import { addAbortListener } from "node:events";
import { readText } from "@ai/toolkit/text/text";
import { modelsAreEqual } from "@oh-my-pi/pi-catalog/models";
import type {
  AgentToolResult,
  CustomTool,
  ExtensionAPI,
  ExtensionContext,
} from "@oh-my-pi/pi-coding-agent";
import { extractTextContent } from "@oh-my-pi/pi-coding-agent/commit/utils";
import { journalCompletion } from "@oh-my-pi/pi-coding-agent/session/model-usage-journal";
import { BorderedLoader } from "@oh-my-pi/pi-coding-agent/ui/overlays/panels/bordered-loader.tsx";
import { signal as uiSignal } from "@oh-my-pi/pi-tui";
import { isRecord, toError } from "@oh-my-pi/pi-utils/type-guards";
import { createSkyFleet } from "farstep/client/sky/sky";
import { SKYLIGHT_TOOLS } from "farstep/skylight/names";
import { createSkylightParameters } from "farstep/skylight/schemas";
import { createSkylight } from "farstep/skylight/skylight";
import * as v from "valibot";
import { compileTool, registerCompiledTool } from "#apps/omp/lib/schema/tool";
import { isolatedSessionOptions, onSessionChange } from "#apps/omp/lib/session/session";
import { DEFAULT_MODELS, type Route, WorkerRoutes } from "./routing";
import { present } from "./runtime/result";

const MAX_REQUESTS = 32;
const TASK = "skylight_task";
const prompt = new URL("./worker.md", import.meta.url);
const names = { JS: SKYLIGHT_TOOLS.skylight, GUIDE: SKYLIGHT_TOOLS.guide };
const { target, cwd } = createSkylightParameters().guideParameters.entries;
const parameters = v.strictObject({
  target,
  cwd,
  task: v.pipe(v.string(), v.regex(/\S/)),
});
type Assignment = v.InferOutput<typeof parameters>;

async function runWorker(
  api: ExtensionAPI,
  ctx: ExtensionContext,
  routes: WorkerRoutes,
  route: Route,
  assignment: Assignment,
  signal: AbortSignal,
  onRoute: (label: string) => void,
) {
  signal.throwIfAborted();
  const { model } = route;
  let started = false;
  const fleet = createSkyFleet();
  const feature = createSkylight(fleet);
  const customTools: CustomTool<Record<string, unknown>, unknown>[] = feature.tools
    .filter((tool) => tool.name === names.JS || tool.name === names.GUIDE)
    .map((tool) => ({
      name: tool.name,
      label: tool.label,
      description:
        tool.name === names.JS
          ? "Run JavaScript in the assigned Skylight REPL"
          : tool.description,
      parameters: { ...tool.parameters },
      strict: false,
      loadMode: "essential",
      approval: tool.approval ?? "exec",
      async execute(id, input, _update, context, toolSignal) {
        signal.throwIfAborted();
        if (!isRecord(input)) throw new Error("Expected Skylight tool arguments");
        // Even a failed cell may have submitted input. Never restart it elsewhere
        if (tool.name === names.JS) started = true;
        const result = await tool.execute(
          { ...input, target: assignment.target, cwd: assignment.cwd },
          {
            id,
            context: ctx,
            signal: toolSignal ? AbortSignal.any([signal, toolSignal]) : signal,
          },
        );
        return present(result, context.sessionManager, tool.name);
      },
    }));
  let requests = 0;
  const journal = journalCompletion(ctx.sessionManager, {
    purpose: TASK,
    usageOnly: true,
  });
  const { session } = await api.pi.createAgentSession({
    ...isolatedSessionOptions(api, ctx, model, "Skylight"),
    disableModelFallback: true,
    disableServerSideFallback: true,
    assertDispatchModel(actual) {
      signal.throwIfAborted();
      if (!modelsAreEqual(actual, model))
        throw new Error("Skylight refused a model switch");
      if (++requests > MAX_REQUESTS)
        throw new Error(
          "Skylight reached its request limit. Inspect the app before continuing",
        );
    },
    systemPrompt: [readText(prompt, "worker", names)],
    customTools,
    toolNames: customTools.map((tool) => tool.name),
    allowRestrictedCustomTools: true,
    settings: api.pi.Settings.isolated({ "retry.enabled": false }),
  });
  try {
    signal.throwIfAborted();
    if (route.fast && !session.setFastMode(true)) route.fast = false;
    onRoute(
      `${route.key} · ${route.fast ? "fast" : "standard"}${route.parent ? " · chat fallback" : ""}`,
    );
    fleet.beginTurn(session.sessionId);
    using _abort = addAbortListener(signal, () => session.agent.abort(signal.reason));
    session.agent.subscribe((event) => {
      if (event.type === "message_end" && event.message.role === "assistant")
        journal?.(event.message);
    });
    // Submit literal text, not an editor prompt with commands or @file expansion
    await session.agent.prompt(assignment.task);
    signal.throwIfAborted();
    const reply = session.getLastAssistantMessage();
    if (reply?.stopReason === "error") {
      const fallback = routes.failure(route, reply);
      if (fallback && !started)
        return { fallback, error: reply.errorMessage || `${route.key} is unavailable` };
      if (started)
        throw new Error(
          `${route.key} stopped after Skylight execution. Inspect the app before continuing; input may have run. ${reply.errorMessage ?? ""}`,
        );
    }
    const text = reply && extractTextContent(reply);
    if (reply?.stopReason !== "stop" || !text)
      throw new Error(
        reply?.errorMessage ||
          "Skylight stopped without a complete report. Inspect before retrying",
      );
    return {
      text,
      details: {
        provider: reply.provider,
        model: reply.model,
        effort: session.thinkingLevel,
        serviceTier: reply.serviceTier,
        chatFallback: route.parent,
        requests,
      },
    };
  } finally {
    await Promise.all([session.dispose(), feature.close()]);
  }
}

export function registerWorker(api: ExtensionAPI) {
  api.registerFlag("skylight-model", {
    description:
      "Ordered Skylight models: comma-separated provider/model or @role entries",
    type: "string",
    default: DEFAULT_MODELS,
  });
  api.registerFlag("skylight-speed", {
    description: "Skylight worker speed: fast or standard",
    type: "string",
  });
  const routes = new WorkerRoutes();
  let active: AbortController | undefined;
  onSessionChange(api, () => active?.abort());

  async function run(
    ctx: ExtensionContext,
    input: Assignment,
    signal: AbortSignal | undefined,
    onRoute: (label: string) => void,
  ) {
    if (active) throw new Error("A Skylight worker is already running");
    active = new AbortController();
    try {
      const stop = signal ? AbortSignal.any([signal, active.signal]) : active.signal;
      let lastError: string | undefined;
      for (const route of routes.candidates(api, ctx)) {
        let result = await runWorker(api, ctx, routes, route, input, stop, onRoute);
        if (result.fallback === "standard") {
          route.fast = false;
          result = await runWorker(api, ctx, routes, route, input, stop, onRoute);
        }
        if (result.fallback === undefined) return result;
        lastError = result.error;
      }
      throw new Error(
        lastError ??
          "No available Skylight model with image and tool support, including the chat model",
      );
    } finally {
      active = undefined;
    }
  }

  registerCompiledTool(
    api,
    compileTool({
      name: TASK,
      label: "Skylight task",
      description: readText(prompt, "delegate", names),
      parameters,
      loadMode: "essential",
      approval: "exec",
      async execute(
        input,
        { context, signal, update },
      ): Promise<AgentToolResult<unknown>> {
        const { text, details } = await run(context, input, signal, (label) =>
          update?.({ content: [{ type: "text", text: label }], details: { label } }),
        );
        return { content: [{ type: "text", text }], details };
      },
    }),
  );

  api.registerCommand("sky", {
    description: "Run a local desktop task in an isolated Skylight worker",
    async handler(args, ctx) {
      if (ctx.mode !== "tui" || !ctx.isIdle() || !api.getActiveTools().includes(TASK)) {
        ctx.ui.notify(
          "/sky requires an idle terminal with skylight_task enabled",
          "warning",
        );
        return;
      }
      if (!args.trim()) {
        ctx.ui.notify("Usage: /sky <local desktop task>", "info");
        return;
      }
      try {
        const controller = new AbortController();
        const label = uiSignal("Selecting model");
        const result = await ctx.ui.custom<string | Error>(
          (_ui, _theme, _keys, done) => {
            void run(ctx, { task: args }, controller.signal, (value) =>
              label.set(value),
            ).then(
              ({ text }) => done(text),
              (error: unknown) => done(toError(error)),
            );
            return BorderedLoader({
              message: () => `Skylight · ${label()}`,
              onAbort: () => controller.abort(),
            });
          },
        );
        if (controller.signal.aborted) {
          ctx.ui.notify(
            "Skylight cancelled. Check the app before repeating input.",
            "info",
          );
          return;
        }
        if (result instanceof Error) throw result;
        api.sendMessage({ customType: TASK, content: result, display: true });
      } catch (error) {
        ctx.ui.notify(`Skylight: ${toError(error).message}`, "error");
      }
    },
  });
}
