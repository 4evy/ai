import type { AgentMessage } from "@oh-my-pi/pi-agent-core";
import type { RpcAgentSessionEventFrame } from "@oh-my-pi/pi-coding-agent/modes/rpc/rpc-types";
import type { SessionEntry } from "@oh-my-pi/pi-coding-agent/session/session-entries";
import { isRecord } from "@oh-my-pi/pi-utils";
import { SummaryHeadings } from "./headings";

const superChat = process.env.SUPER_ENGINEERING_MANAGED_AGENT === "1";
const plainThoughts =
  superChat &&
  process.argv.some(
    (arg, i) =>
      arg === "--mode=rpc-ui" || (arg === "--mode" && process.argv[i + 1] === "rpc-ui"),
  );

type Assistant = Extract<AgentMessage, { role: "assistant" }>;

function presentAssistant(message: Assistant): Assistant {
  if (!plainThoughts) return message;
  let content: Assistant["content"] | undefined;
  for (const [index, block] of message.content.entries()) {
    if (block.type !== "thinking" || !block.summary || block.narration) continue;
    if (!block.thinking.trimStart().startsWith("**")) continue;
    const thinking = new SummaryHeadings().push(block.thinking, true);
    if (thinking === block.thinking) continue;
    content ??= message.content.slice();
    content[index] = { ...block, thinking };
  }
  return content ? { ...message, content } : message;
}

/** Replace only an opted-in text-only result, leaving side channels intact */
function presentToolResult<T>(result: T): T {
  if (!superChat || !isRecord(result) || !isRecord(result.details)) return result;
  const { content } = result;
  if (
    !Array.isArray(content) ||
    !content.length ||
    content.some((block) => block?.type !== "text")
  )
    return result;
  if (typeof result.details.rpcDisplay !== "string") return result;
  const { rpcDisplay, ...details } = result.details;
  return { ...result, details, content: [{ type: "text", text: rpcDisplay }] };
}

/** Project extension display text without editing the session or model history */
export function presentRpcMessage<T extends AgentMessage | SessionEntry>(
  message: T,
): T {
  if (
    "type" in message &&
    message.type === "message" &&
    (message.message.role === "assistant" || message.message.role === "toolResult")
  ) {
    const result = presentRpcMessage(message.message);
    return result === message.message ? message : { ...message, message: result };
  }
  if (!("type" in message) && message.role === "assistant") {
    const result = presentAssistant(message);
    return result.content === message.content
      ? message
      : { ...message, content: result.content };
  }
  if ("role" in message && message.role === "toolResult")
    return presentToolResult(message);
  if (
    (("role" in message && message.role === "custom") ||
      ("type" in message && message.type === "custom_message")) &&
    "display" in message &&
    message.display &&
    "details" in message &&
    isRecord(message.details) &&
    typeof message.details.rpcDisplay === "string"
  ) {
    return { ...message, content: message.details.rpcDisplay };
  }
  return message;
}

function presentRpcEvent(frame: RpcAgentSessionEventFrame): RpcAgentSessionEventFrame {
  switch (frame.type) {
    case "message_start":
    case "message_end": {
      const message = presentRpcMessage(frame.message);
      return message === frame.message ? frame : { ...frame, message };
    }
    case "agent_end":
      return { ...frame, messages: frame.messages.map(presentRpcMessage) };
    case "tool_execution_update": {
      const partialResult = presentToolResult(frame.partialResult);
      return partialResult === frame.partialResult
        ? frame
        : { ...frame, partialResult };
    }
    case "tool_execution_end": {
      const result = presentToolResult(frame.result);
      return result === frame.result ? frame : { ...frame, result };
    }
    case "turn_end": {
      const message = presentRpcMessage(frame.message);
      return message === frame.message && !frame.toolResults.length
        ? frame
        : { ...frame, message, toolResults: frame.toolResults.map(presentToolResult) };
    }
    default:
      return frame;
  }
}

type Update = Extract<RpcAgentSessionEventFrame, { type: "message_update" }>;

/** Project updates before the wire drops the partial snapshot and its provenance */
export class RpcThoughtDisplay {
  readonly #streams = new Map<string, Map<number, SummaryHeadings>>();

  forward(
    frame: RpcAgentSessionEventFrame,
    send: (frame: RpcAgentSessionEventFrame) => void,
  ): void {
    if (plainThoughts) {
      if (frame.type === "message_update") {
        this.#update(frame, send);
        return;
      }
      if (frame.type === "message_end") this.#streams.delete(frame.messageId);
      if (frame.type === "agent_end") this.#streams.clear();
    }
    send(presentRpcEvent(frame));
  }

  #update(frame: Update, send: (frame: Update) => void): void {
    const event = frame.assistantMessageEvent;
    const message = presentRpcMessage(frame.message);
    if (!("partial" in event)) {
      const terminal =
        event.type === "done"
          ? { ...event, message: presentAssistant(event.message) }
          : { ...event, error: presentAssistant(event.error) };
      send({ ...frame, message, assistantMessageEvent: terminal });
      return;
    }
    const partial =
      event.partial === frame.message && message.role === "assistant"
        ? message
        : presentAssistant(event.partial);
    let update = event;
    if (event.type === "thinking_delta" || event.type === "thinking_end") {
      const { contentIndex } = event;
      const block = event.partial.content[contentIndex];
      let streams = this.#streams.get(frame.messageId);
      if (event.type === "thinking_end") {
        const tail = streams?.get(contentIndex)?.finish();
        streams?.delete(contentIndex);
        if (tail)
          send({
            ...frame,
            message,
            assistantMessageEvent: {
              type: "thinking_delta",
              contentIndex,
              delta: tail,
              partial,
            },
          });
        if (block?.type === "thinking" && block.summary && !block.narration)
          update = {
            ...event,
            content: new SummaryHeadings().push(event.content, true),
          };
      } else if (block?.type === "thinking" && block.summary && !block.narration) {
        if (!streams) {
          streams = new Map();
          this.#streams.set(frame.messageId, streams);
        }
        let stream = streams.get(contentIndex);
        if (!stream) {
          stream = new SummaryHeadings();
          streams.set(contentIndex, stream);
        }
        const delta = stream.push(event.delta);
        if (delta !== event.delta) update = { ...event, delta };
      }
    }
    send(
      partial === event.partial && message === frame.message && update === event
        ? frame
        : { ...frame, message, assistantMessageEvent: { ...update, partial } },
    );
  }
}
