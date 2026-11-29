import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { todoMatchesAnyDescription } from "@oh-my-pi/pi-coding-agent/tools/details/todo";
import {
  getLiveHudTodoDescriptions,
  setLiveHudRenderer,
} from "@oh-my-pi/pi-coding-agent/ui/dock/live-hud";
import { setStatusLinePresentation } from "@oh-my-pi/pi-coding-agent/ui/status/presentation";
import {
  defineToolLook,
  toolLook,
  toolProps,
} from "@oh-my-pi/pi-coding-agent/ui/styles/tools/look";
import "@oh-my-pi/pi-coding-agent/ui/styles/tools/todo";
import { createEvalRenderer } from "@oh-my-pi/pi-coding-agent/ui/tools/eval";
import { registerToolPresenter } from "@oh-my-pi/pi-coding-agent/ui/tools/registry";
import { todoPresenter } from "@oh-my-pi/pi-coding-agent/ui/tools/todo";
import { truncate } from "@oh-my-pi/pi-tui/text/width";
import { compactStatusLine } from "../../lib/compact/billing";
import { compactEvalHistory } from "../../lib/compact/eval/history";
import { compactLiveHudRenderer } from "../../lib/compact/hud";
import {
  compactEvalPresentation,
  installCompactRendererPolicies,
} from "../../lib/compact/renderers";
import { installCompactRibbon } from "../../lib/compact/ribbon";
import { queuedScriptRenderer } from "../../lib/compact/script/queued";
import { summarizeTodos } from "../../lib/todo/summary";

function installCompactTodoLook(): void {
  const stock = toolLook("todo");
  if (!stock) throw new Error("OMP did not register the stock Todo look");
  defineToolLook("compact-todo", {
    ...stock,
    paint(node, cx) {
      const props = toolProps(node);
      const summary = props.term?.compactSummary;
      if (
        typeof summary !== "string" ||
        !summary ||
        props.term?.ops ||
        props.tone === "error" ||
        props.status === "error"
      ) {
        return stock.paint(node, cx);
      }
      const { theme, width } = cx;
      const glyph = theme.fg("accent", theme.symbols.symbol("tool.todo"));
      const head = `${glyph} ${theme.fg("accent", "Todo")} ${theme.fg("dim", summary)}`;
      return { rows: [truncate(head, width, theme.symbols.ellipsis)] };
    },
  });
}

const compactTodoPresenter: typeof todoPresenter = {
  ...todoPresenter,
  result(result, state, args) {
    const stock = todoPresenter.result?.(result, state, args);
    if (state.expanded || result.isError) return stock;
    const phases = result.details?.phases;
    if (!phases?.some((phase) => phase.tasks.length > 0)) return stock;
    const descriptions = getLiveHudTodoDescriptions();
    const summary = summarizeTodos(phases, (task) =>
      todoMatchesAnyDescription(task.content, descriptions),
    );
    const progress = `${summary.closed}/${summary.total}`;
    return {
      ...stock,
      open: false,
      term: {
        look: "compact-todo",
        compactSummary: `${progress} done${summary.current ? ` · ${summary.current}` : ""}`,
        margin: false,
      },
    };
  },
};

const compactEvalRenderer = createEvalRenderer(
  compactEvalHistory,
  compactEvalPresentation,
);

export default function compact(_api: ExtensionAPI) {
  // Host registries are process-wide, just like the replaced policy
  setStatusLinePresentation(compactStatusLine);
  setLiveHudRenderer(compactLiveHudRenderer);
  installCompactRibbon();
  installCompactRendererPolicies();
  installCompactTodoLook();
  registerToolPresenter("todo", compactTodoPresenter);
  registerToolPresenter("eval", compactEvalRenderer);
  registerToolPresenter("tool-command:queued", queuedScriptRenderer);
}
