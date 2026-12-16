import { isIP } from "node:net";
import { networkInterfaces } from "node:os";
import {
  buildRemoteCommand,
  ensureConnection,
  ensureHostInfo,
  extractProbePayload,
  type SSHConnectionTarget,
  type SSHHostInfo,
} from "@oh-my-pi/pi-coding-agent/ssh/connection-manager";
import { wrapInPosixShell } from "@oh-my-pi/pi-coding-agent/ssh/utils";
import { ptree } from "@oh-my-pi/pi-utils";
import ipaddr from "ipaddr.js";

const CONNECTION_MARKER = "OMP_SSH_CONNECTION=";

function address(value: string) {
  return ipaddr.process(value.replace(/%.*/, ""));
}

/** Inspect the authenticated server's actual endpoint, not its OpenSSH alias */
export async function isSameMachineSSH(
  target: SSHConnectionTarget,
  opts: {
    /** File transfers already have a verified shell and need clean stdout */
    shell?: SSHHostInfo["transferShell"];
    signal?: AbortSignal | undefined;
    timeoutMs?: number;
  } = {},
): Promise<boolean> {
  const signal = ptree.combineSignals(opts.signal, opts.timeoutMs ?? 30_000);
  signal?.throwIfAborted();
  let shell = opts.shell;
  if (!shell) {
    await ensureConnection(target);
    shell = (await ensureHostInfo(target)).transferShell;
    if (!shell) throw new Error("SSH transfer requires a verified POSIX shell");
  }
  const command = `printf "\\n${CONNECTION_MARKER}%s\\n" "$SSH_CONNECTION"`;
  const args = await buildRemoteCommand(target, wrapInPosixShell(shell, command));
  signal?.throwIfAborted();
  const { stdout, stderr } = await ptree.exec(
    ["ssh", ...args],
    signal ? { signal } : {},
  );
  const payload = extractProbePayload(stdout, stderr, CONNECTION_MARKER);
  const connection = payload?.split(/\s+/);
  const serverAddress = connection?.[2];
  if (
    connection?.length !== 4 ||
    !serverAddress ||
    !isIP(serverAddress.split("%")[0] ?? "")
  ) {
    throw new Error("SSH server did not report its actual endpoint in SSH_CONNECTION");
  }
  // A probe can tolerate banners, but a file transfer cannot distinguish
  // stdout from a login script from the bytes of a raw file
  if (opts.shell && stdout !== `\n${CONNECTION_MARKER}${payload}\n`) {
    throw new Error("ssh://: unexpected shell output would corrupt file transfers");
  }
  const endpoint = address(serverAddress);
  if (endpoint.range() === "loopback") return true;
  const normalized = endpoint.toString();
  return Object.values(networkInterfaces()).some((entries) =>
    entries?.some((entry) => address(entry.address).toString() === normalized),
  );
}
