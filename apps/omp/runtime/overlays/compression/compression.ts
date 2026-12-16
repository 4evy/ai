import type {
  SSHConnectionTarget,
  SSHHostInfo,
} from "@oh-my-pi/pi-coding-agent/ssh/connection-manager";
import type { RemoteFileWriteOptions } from "@oh-my-pi/pi-coding-agent/ssh/file-transfer";
import { wrapInPosixShell } from "@oh-my-pi/pi-coding-agent/ssh/utils";
import { $which, ptree, readBoundedBody } from "@oh-my-pi/pi-utils";
import { hasFsCode } from "@oh-my-pi/pi-utils/fs-error";
import { isSameMachineSSH } from "./endpoint";

type SpawnTransfer = <In extends Uint8Array | "pipe">(
  target: SSHConnectionTarget,
  command: string,
  options: RemoteFileWriteOptions,
  stdin?: In,
) => Promise<ptree.ChildProcess<In>>;

/** Leave room for upstream's extra truncation byte before building shell text */
export function transferReadLimit(maxBytes: number): number {
  if (
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 0 ||
    maxBytes >= Number.MAX_SAFE_INTEGER
  ) {
    throw new Error("ssh://: maxBytes must be a nonnegative safe byte bound");
  }
  return maxBytes + 1;
}

function requireZstd(): void {
  if (!$which("zstd"))
    throw new Error(
      "Remote file transfers require zstd on the local and remote PATH; no gzip fallback is used",
    );
}

/** Keep compression and process lifetimes out of upstream's file operations */
export async function createFileTransfer(
  target: SSHConnectionTarget,
  shell: NonNullable<SSHHostInfo["transferShell"]>,
  signal: AbortSignal | undefined,
  spawnSsh: SpawnTransfer,
  checkEdit?: (child: ptree.ChildProcess, stdout: Uint8Array) => Promise<void>,
) {
  const options = signal ? { signal } : {};
  const compressed = !(await isSameMachineSSH(target, { shell, signal, timeoutMs: 0 }));
  if (compressed) requireZstd();
  // The endpoint probe, SSH process and codec share one transfer deadline
  const transferOptions = { ...options, timeoutMs: 0 };
  const spawn = <In extends Uint8Array | "pipe">(command: string, stdin?: In) =>
    spawnSsh(target, wrapInPosixShell(shell, command), transferOptions, stdin);
  // Edits can return a symlink target instead of file bytes, even on writes
  const diagnosticLimit = checkEdit ? 8192 : 0;
  async function output(
    child: ptree.ChildProcess,
    stream: ReadableStream<Uint8Array>,
    limit = 0,
  ): Promise<Uint8Array> {
    const body = await readBoundedBody(
      new Response(stream),
      Math.max(limit, diagnosticLimit),
      options,
    );
    if (!body || body.truncated)
      throw new Error("SSH transfer exceeded its byte bound");
    if (checkEdit) await checkEdit(child, body.bytes);
    else await child.exitedCleanly;
    if (body.bytes.length > limit)
      throw new Error("SSH transfer exceeded its byte bound");
    return body.bytes;
  }

  return {
    stageInput(size: number): string {
      const input = compressed ? "zstd -q -d -c -M64MB" : "cat";
      // A dropped stdin can look like successful EOF to cat
      return `${input} > "$t" && { [ "$(wc -c < "$t")" -eq ${size} ] || { echo 'ssh://: incomplete write' >&2; exit 1; }; }`;
    },
    async read(command: string, limit: number): Promise<Uint8Array> {
      // Isolate upstream's exec/exit in a subshell. Compress even an edit
      // refusal's link target, then propagate the producer's reserved status
      const remote = compressed
        ? `command -v zstd >/dev/null 2>&1 || { echo 'ssh://: remote zstd is required' >&2; exit 1; }; ` +
          `t=$(mktemp) || exit 1; trap 'rm -f -- "$t"' 0; (\n${command}\n) > "$t"; ` +
          `s=$?; zstd -q -c -- "$t" || exit 1; exit "$s"`
        : command;
      using child = await spawn(remote);
      if (!compressed) return await output(child, child.stdout, limit);
      using decoder = ptree.spawn(["zstd", "-q", "-d", "-c", "-M64MB"], {
        stdin: "pipe",
        ...options,
      });
      const [raw] = await Promise.all([
        output(child, decoder.stdout, limit),
        pipeTransferBytes(child.stdout, decoder),
      ]);
      // A remote failure takes precedence over an empty decoder stream
      await decoder.exitedCleanly;
      return raw;
    },
    async write(command: string, content: Uint8Array): Promise<void> {
      if (compressed) {
        using encoder = ptree.spawn(["zstd", "-q", "-c"], {
          stdin: content,
          ...options,
        });
        using child = await spawn(command, "pipe");
        await Promise.all([
          output(child, child.stdout),
          pipeTransferBytes(encoder.stdout, child),
          encoder.exitedCleanly,
        ]);
      } else {
        using child = await spawn(command, content);
        await output(child, child.stdout);
      }
    },
  };
}

async function pipeTransferBytes(
  stream: ReadableStream<Uint8Array>,
  consumer: ptree.ChildProcess<"pipe">,
): Promise<void> {
  const sink = consumer.stdin;
  try {
    for await (const chunk of stream) {
      sink.write(chunk);
      await sink.flush();
    }
    await sink.end();
  } catch (error) {
    // Surface the receiver's diagnostic when it closes stdin early
    if (hasFsCode(error, "EPIPE")) await consumer.exitedCleanly;
    throw error;
  }
}
