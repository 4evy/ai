import {
  frameInner,
  frameRows,
  statusIcon,
  statusLine,
} from "@oh-my-pi/pi-coding-agent/ui/styles/tools/frame";
import {
  defineToolLook,
  toolProps,
} from "@oh-my-pi/pi-coding-agent/ui/styles/tools/look";
import type { ToolView } from "@oh-my-pi/pi-coding-agent/ui/tools/contract";
import { jsx } from "@oh-my-pi/pi-tui/jsx-runtime";
import { plainText } from "@oh-my-pi/pi-tui/term/painters/picker";

const look = "compact-queued-script";

/** Keep queued scripts about the operation until their arguments are expanded */
export function queuedScript(
  label: string,
  args: Record<string, unknown>,
): ToolView | undefined {
  if (typeof args.script !== "string" && !Array.isArray(args.steps)) return undefined;
  const title =
    typeof args.name === "string" && args.name.trim() ? args.name.trim() : label;
  const target =
    typeof args.target === "string" && args.target !== "local"
      ? `SSH · ${args.target}`
      : "Local";
  return {
    head: { title, target: `Queued · ${label} · ${target}`, targetKind: "text" },
    body: jsx(
      "code",
      {
        text: JSON.stringify(args, null, 2),
        lang: "json",
        preview: { lines: 0 },
      },
      "arguments",
    ),
    preview: "children",
    tone: "pending",
    term: { look },
  };
}

export function installQueuedScriptLook(): void {
  defineToolLook(look, {
    paint(node, cx) {
      const { theme, width } = cx;
      const title = plainText(toolProps(node).title);
      const inner = Math.max(1, frameInner(width));
      const lines = node.children().flatMap((child) => cx.paint(child, inner).rows);
      return {
        rows: frameRows(theme, width, {
          head: statusLine(theme, { glyph: statusIcon(cx, "pending"), title }),
          sections: [{ lines }],
          bg: "toolPendingBg",
        }),
      };
    },
  });
}
