import { routedModelsAreEqual } from "@oh-my-pi/pi-catalog/models";
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { formatModelStringWithRouting } from "@oh-my-pi/pi-coding-agent/config/model-resolver";

const PROVIDER = "openai-codex";
const MODEL = "gpt-6-luna";

export default function quick(api: ExtensionAPI) {
  type Model = NonNullable<ExtensionContext["model"]>;
  let restore: { previous: Model; quick: Model } | undefined;

  api.on("session_switch", async (event, ctx) => {
    const pending = restore;
    restore = undefined;
    if (
      event.reason === "new" &&
      pending &&
      routedModelsAreEqual(ctx.models.current(), pending.quick) &&
      !(await api.setModel(pending.previous, { ephemeral: true }))
    ) {
      ctx.ui.notify("Could not restore the previous chat model", "warning");
    }
  });

  api.registerCommand("quick", {
    description: "Start a fresh GPT-6 Luna chat without changing the startup model",
    handler: async (_args, ctx) => {
      const model = ctx.models.resolve(`${PROVIDER}/${MODEL}`);
      if (model?.provider !== PROVIDER || model.id !== MODEL) {
        ctx.ui.notify(`Quick model is unavailable: ${PROVIDER}/${MODEL}`, "error");
        return;
      }

      await ctx.newSession({
        setup: async (sessionManager) => {
          // Read after session_switch: an earlier /quick may just have restored it
          const previous = ctx.models.current();
          if (previous) {
            sessionManager.appendModelChange(formatModelStringWithRouting(previous));
            if (routedModelsAreEqual(previous, model)) return;
          }
          if (!(await api.setModel(model, { ephemeral: true }))) {
            ctx.ui.notify("Could not select GPT-6 Luna for the new chat", "error");
          } else if (previous) {
            restore = { previous, quick: model };
          }
        },
      });
    },
  });
}
