import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { isRecord } from "@oh-my-pi/pi-utils/type-guards";
import { createSkyFleet } from "farstep/client/sky/sky";
import { SKYLIGHT_TOOLS } from "farstep/skylight/names";
import { createSkylightParameters } from "farstep/skylight/schemas";
import { createSkylight } from "farstep/skylight/skylight";
import * as v from "valibot";
import { registerCompiledTool } from "#apps/omp/lib/schema/tool";
import { onSessionChange } from "#apps/omp/lib/session/session";
import { skylightPresentation } from "./presentation";
import { present } from "./runtime/result";
import { registerWorker } from "./worker";

export default function skylight(api: ExtensionAPI) {
  registerWorker(api);
  const fleet = createSkyFleet();
  const feature = createSkylight<ExtensionContext>(fleet);
  const { guideParameters } = createSkylightParameters();
  const targets: Record<string, (input: unknown) => string> = {
    [SKYLIGHT_TOOLS.guide]: (input) => {
      const parsed = v.safeParse(guideParameters, input);
      return parsed.success ? parsed.output.topic : "Loading guidance";
    },
    [SKYLIGHT_TOOLS.skylight]: (input) =>
      isRecord(input) && typeof input.title === "string"
        ? input.title
        : isRecord(input) && input.reset
          ? "Reset runtime"
          : "Run JavaScript",
  };
  for (const tool of feature.tools) {
    const target = targets[tool.name];
    registerCompiledTool(
      api,
      tool,
      target ? { ...skylightPresentation(tool.label, target), hidden: true } : {},
      {
        complete: (result, context) =>
          present(result, context.sessionManager, tool.name),
      },
    );
  }
  api.on("agent_start", (_event, ctx) => {
    fleet.beginTurn(ctx.sessionManager.getSessionId());
  });
  api.on("agent_end", async (event) => {
    if (!event.willContinue) await fleet.endTurn();
  });
  onSessionChange(api, feature.close);
}
