import { truncateTail } from "@oh-my-pi/pi-coding-agent/tools/streaming-output";
import { sanitizeText } from "@oh-my-pi/pi-utils";
import type { JobSnapshot } from "farstep/protocol/jobs/protocol";
import { JOB_OUTPUT_MAX_BYTES } from "farstep/protocol/jobs/protocol";
import { isJobTerminal as terminal } from "farstep/protocol/jobs/states";
import { hasTerminalRedraw } from "./output";
import type { DeliveryRecord, Logs } from "./types";

const UTF8_WIDTHS = [
  { first: 0xc2, last: 0xdf, width: 2 },
  { first: 0xe0, last: 0xef, width: 3 },
  { first: 0xf0, last: 0xf4, width: 4 },
] as const;
const MAX_UTF8_WIDTH = 4;

export interface OutputRead {
  bytes: Uint8Array;
  startCursor: number;
  cursor: number;
  availableEnd: number;
  availableStart: number;
  requestedCursor: number;
  replay: boolean;
  lines: number;
}

function incompleteUtf8Tail(bytes: Uint8Array): number {
  let pendingLength = 0;
  if (bytes.length) {
    let index = bytes.length - 1;
    while (
      index >= Math.max(0, bytes.length - MAX_UTF8_WIDTH) &&
      ((bytes[index] ?? 0) & 0xc0) === 0x80
    )
      index--;
    const lead = bytes[index] ?? 0;
    const width =
      UTF8_WIDTHS.find(({ first, last }) => lead >= first && lead <= last)?.width ?? 1;
    if (index >= 0 && width > bytes.length - index)
      pendingLength = bytes.length - index;
  }
  return pendingLength;
}

function replayPrefix(read: OutputRead): OutputRead {
  // Invalid UTF-8 can expand one input byte into three replacement bytes
  const maximum = Math.floor(JOB_OUTPUT_MAX_BYTES / 3);
  let bytes = read.bytes.subarray(0, maximum);
  let newline = bytes.indexOf(10);
  for (let lines = 1; newline >= 0 && lines !== read.lines; lines++)
    newline = bytes.indexOf(10, newline + 1);
  if (newline >= 0) bytes = bytes.subarray(0, newline + 1);
  return { ...read, bytes, cursor: read.startCursor + bytes.length };
}

export function decodeOutput(
  delivery: DeliveryRecord,
  read: OutputRead | undefined,
  snapshot: JobSnapshot,
  logs: Logs,
): { logs: Logs; pending: string | undefined; redrawing: boolean } {
  if (!read) return snapshotOutput(delivery, logs);
  if (read.replay) read = replayPrefix(read);
  const cursor = read.replay ? read.requestedCursor : (delivery.outputCursor ?? 0);
  const gap = outputGap(read, cursor);
  const { text, pending } = decodeBytes(delivery, read, snapshot, cursor);
  const limits = { maxLines: read.lines, maxBytes: JOB_OUTPUT_MAX_BYTES };
  const rawTail = read.replay ? text : truncateTail(text, limits).content;
  const plain = sanitizeText(text);
  const plainTail =
    plain === text
      ? rawTail
      : read.replay
        ? plain
        : truncateTail(plain, limits).content;
  const truncation =
    rawTail !== text || plainTail !== plain
      ? "[Earlier unread output omitted by the response limit]\n"
      : "";
  const rawText = gap + truncation + rawTail;
  return {
    logs: {
      ...logs,
      ...(read.replay
        ? {
            cursor: read.cursor - (pending ? Buffer.byteLength(pending, "base64") : 0),
          }
        : {}),
      text: gap + truncation + plainTail,
      rawText,
      ...(gap || truncation ? { outputGap: gap + truncation } : {}),
      outputRange: {
        startCursor: read.startCursor,
        requestedCursor: cursor,
        availableStart: read.availableStart,
        availableEnd: read.availableEnd,
        retentionGap: cursor < read.availableStart,
        responseTruncated:
          Boolean(truncation) ||
          read.startCursor > Math.max(cursor, read.availableStart),
      },
    },
    pending: read.replay ? undefined : pending,
    redrawing: Boolean(delivery.terminalRedraw || hasTerminalRedraw(text)),
  };
}

function snapshotOutput(delivery: DeliveryRecord, logs: Logs) {
  // Caller-provided snapshots are safe for screens, never for unread log replay
  const unread = logs.cursor > (delivery.outputCursor ?? 0);
  return {
    logs: {
      ...logs,
      text: unread ? logs.text : "",
      rawText: unread ? logs.rawText : "",
    },
    pending: undefined,
    redrawing: delivery.terminalRedraw ?? false,
  };
}

function outputGap(read: OutputRead, cursor: number): string {
  const gap =
    read.startCursor > cursor && read.cursor > cursor
      ? cursor < read.availableStart
        ? `[Output before byte ${read.availableStart} is no longer retained; this view starts at byte ${read.startCursor}]\n`
        : `[Earlier unread output omitted; this view starts at byte ${read.startCursor}]\n`
      : "";
  return gap;
}

function decodeBytes(
  delivery: DeliveryRecord,
  read: OutputRead,
  snapshot: JobSnapshot,
  cursor: number,
) {
  const offset = Math.max(0, cursor - read.startCursor);
  let bytes = offset ? read.bytes.subarray(offset) : read.bytes;
  const continuing =
    !read.replay && cursor === delivery.outputCursor && cursor >= read.startCursor;
  if (continuing && delivery.decoderPending && read.cursor >= cursor)
    bytes = Buffer.concat([Buffer.from(delivery.decoderPending, "base64"), bytes]);
  const streaming = !terminal(snapshot.state) || read.cursor < read.availableEnd;
  const pendingLength = streaming ? incompleteUtf8Tail(bytes) : 0;
  const text = new TextDecoder("utf-8", {
    ignoreBOM: cursor > 0 || read.startCursor > 0,
  }).decode(pendingLength ? bytes.subarray(0, -pendingLength) : bytes);
  const pending = pendingLength ? bytes.subarray(-pendingLength).toBase64() : undefined;
  return { text, pending };
}
