import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { setLiveHudRenderer } from "@oh-my-pi/pi-coding-agent/ui/dock/live-hud";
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
import { isUiNode } from "@oh-my-pi/pi-tui";
import { plainText } from "@oh-my-pi/pi-tui/term/painters/picker";
import { flattenLine } from "@oh-my-pi/pi-tui/text/sanitize";
import { truncate } from "@oh-my-pi/pi-tui/text/width";
import type { TspChecklistProps, TspText } from "@oh-my-pi/pi-wire";
import { compactStatusLine } from "../../lib/compact/billing";
import { compactEvalHistory } from "../../lib/compact/eval/history";
import { compactLiveHudRenderer } from "../../lib/compact/hud";
import {
  compactEvalPresentation,
  installCompactRendererPolicies,
} from "../../lib/compact/renderers";
import { installCompactRibbon } from "../../lib/compact/ribbon";
import { queuedScriptRenderer } from "../../lib/compact/script/queued";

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
    if (state.expanded || !isUiNode(stock?.body) || stock.body.kind !== "checklist")
      return stock;
    // The stock checklist already marks pending tasks matched by live subagents
    const { phases } = stock.body.props() as TspChecklistProps;
    let current: TspText | undefined;
    for (const phase of phases) {
      const active = phase.items.find((item) => item.status === "active");
      if (active) {
        current = active.text;
        break;
      }
      current ??= phase.items.find((item) => item.status === "pending")?.text;
    }
    const task = flattenLine(plainText(current));
    return {
      ...stock,
      open: false,
      term: {
        look: "compact-todo",
        compactSummary: `${plainText(stock.head?.target)} done${task ? ` · ${task}` : ""}`,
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
