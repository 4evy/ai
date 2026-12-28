import Gio from "gi://Gio";
import GLib from "gi://GLib";
import { label, RULES_FILENAME, SLOT_COUNT, workspace } from "./rules";

const SOURCE_HASH = "@SOURCE_HASH@";
const RELOAD = "Sway has not loaded this version of the workspace rules; reload Sway";

interface Node {
  id: number;
  type: string;
  name: string | null;
  app_id?: string | null;
  pid?: number | null;
  current_workspace?: string | null;
  focused: boolean;
  nodes: Node[];
  floating_nodes: Node[];
}
interface Window {
  id: number;
  pid: number | null;
  label: string | null;
  workspace: string | null;
}
interface Lease {
  id: string;
  slot: number;
  workspace: string;
  released: boolean;
}

function read(path: string): string {
  const [, bytes] = GLib.file_get_contents(path);
  return new TextDecoder().decode(bytes);
}

export class SwayRouter {
  readonly environment: Record<string, string>;
  private readonly socket: string;
  private readonly leases = new Map<string, Lease>();

  constructor() {
    const socket = GLib.getenv("SWAYSOCK");
    const display = GLib.getenv("WAYLAND_DISPLAY");
    if (!socket || !display) throw new Error("An active Sway session is required");
    this.socket = socket;
    this.environment = {
      SWAYSOCK: socket,
      WAYLAND_DISPLAY: display,
      XDG_CURRENT_DESKTOP: "sway",
      DBUS_SESSION_BUS_ADDRESS: GLib.getenv("DBUS_SESSION_BUS_ADDRESS") ?? "",
      FARSTEP_WORKSPACE_SCOPE_PARENT: GLib.getenv("INVOCATION_ID")
        ? "farstep-desktop.service"
        : "",
    };
  }

  get hasLeases(): boolean {
    return this.leases.size > 0;
  }

  private ipc(type: "get_config" | "get_tree"): unknown {
    const process = Gio.Subprocess.new(
      [
        "timeout",
        "--kill-after=1s",
        "5s",
        "swaymsg",
        "--socket",
        this.socket,
        "--raw",
        "--type",
        type,
      ],
      Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
    );
    const [, stdout, stderr] = process.communicate_utf8(null, null);
    if (!process.get_successful())
      throw new Error(
        `Sway ${type} failed: ${stderr?.trim() || "IPC did not complete"}`,
      );
    return JSON.parse(stdout ?? "");
  }

  private checkRules(): void {
    const path = `${GLib.get_user_config_dir()}/farstep/${RULES_FILENAME}`;
    const packagePath = GLib.getenv("FARSTEP_PACKAGE_PATH");
    if (!packagePath) throw new Error("Workspace package path is missing");
    const expected = read(
      `${packagePath}/share/farstep/native/${RULES_FILENAME}`,
    ).replaceAll("@PACKAGE@", packagePath);
    if (read(path) !== expected)
      throw new Error(`Sway workspace rules are missing or stale: ${path}`);

    const { config } = this.ipc("get_config") as { config: string };
    const include = `include ${JSON.stringify(path)}`;
    const first = config.split("\n").find((line) => {
      const trimmed = line.trim();
      return trimmed && !trimmed.startsWith("#");
    });
    if (first?.trim() !== include)
      throw new Error(`Sway prerequisite: put ${include} first in your Sway config`);

    const markerPath = `${GLib.get_user_runtime_dir()}/farstep/sway-routing.json`;
    const file = Gio.File.new_for_path(markerPath);
    if (!file.query_exists(null)) throw new Error(RELOAD);
    const info = file.query_info(
      "standard::type,standard::size,unix::uid,unix::mode",
      Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,
      null,
    );
    const uid = new Gio.Credentials().get_unix_user();
    if (
      info.get_file_type() !== Gio.FileType.REGULAR ||
      info.get_size() > 4096 ||
      info.get_attribute_uint32("unix::uid") !== uid ||
      (info.get_attribute_uint32("unix::mode") & 0o077) !== 0
    )
      throw new Error("Sway routing acknowledgement is not private and owned");
    const marker = JSON.parse(read(markerPath)) as {
      hash: string;
      socket: string;
      pid: number;
      startTime: string;
    };
    if (marker.hash !== SOURCE_HASH || marker.socket !== this.socket)
      throw new Error(RELOAD);

    const connection = new Gio.SocketClient({ timeout: 5 }).connect(
      new Gio.UnixSocketAddress({ path: this.socket }),
      null,
    );
    try {
      const peer = connection.get_socket().get_credentials();
      if (peer.get_unix_user() !== uid || peer.get_unix_pid() !== marker.pid)
        throw new Error(RELOAD);
    } finally {
      connection.close(null);
    }
    const startTime = read(`/proc/${marker.pid}/stat`).split(") ")[1]?.split(" ")[19];
    if (!startTime || startTime !== marker.startTime) throw new Error(RELOAD);
  }

  private snapshot() {
    const root = this.ipc("get_tree") as Node;
    // The tree includes the current workspace of each real output and the scratchpad
    const visible = new Set<string>();
    for (const output of root.nodes) {
      if (output.type === "output" && output.current_workspace)
        visible.add(output.current_workspace.toLowerCase());
    }
    if (!visible.size) throw new Error("Sway has no active output");

    const windows: Window[] = [];
    const workspaces = new Set<string>();
    let focusedWindow: number | null = null;
    let activeWorkspace: string | null = null;
    const visit = (node: Node, workspace: string | null) => {
      if (node.type === "workspace" && node.name) {
        workspace = node.name;
        workspaces.add(workspace.toLowerCase());
      }
      if (node.focused) activeWorkspace = workspace;
      if (
        (node.type === "con" || node.type === "floating_con") &&
        (node.pid || node.app_id)
      ) {
        if (node.focused) focusedWindow = node.id;
        windows.push({
          id: node.id,
          pid: node.pid ?? null,
          label: node.app_id ?? null,
          workspace,
        });
      }
      for (const child of node.nodes) visit(child, workspace);
      for (const child of node.floating_nodes) visit(child, workspace);
    };
    visit(root, null);
    return { activeWorkspace, focusedWindow, visible, windows, workspaces };
  }

  inspect() {
    this.checkRules();
    const { activeWorkspace, focusedWindow, windows } = this.snapshot();
    return {
      backend: "sway-workspace",
      sourceSha256: SOURCE_HASH,
      activeWorkspace,
      focusedWindow,
      leases: Array.from(this.leases.values(), (lease) => ({
        ...lease,
        windows: windows.filter((window) => window.label === label(lease.slot)),
      })),
    };
  }

  reserve(id: string): string {
    if (this.leases.has(id)) throw new Error("Reused workspace lease");
    this.checkRules();
    const { windows, workspaces } = this.snapshot();
    const used = new Set(Array.from(this.leases.values(), (lease) => lease.slot));
    // Sway resolves managed workspace names case-insensitively
    for (let slot = 1; slot <= SLOT_COUNT; slot++) {
      const name = workspace(slot);
      const appId = label(slot);
      if (
        used.has(slot) ||
        workspaces.has(name.toLowerCase()) ||
        windows.some((window) => window.label === appId)
      )
        continue;
      this.leases.set(id, { id, slot, workspace: name, released: false });
      return appId;
    }
    throw new Error(`All ${SLOT_COUNT} isolated workspace slots are in use`);
  }

  ready(id: string): void {
    const lease = this.leases.get(id);
    if (!lease || lease.released)
      throw new Error("Workspace lease is missing or released");
    this.checkRules();
    // The user can claim the name while the child is joining its process scope
    if (this.snapshot().workspaces.has(lease.workspace.toLowerCase()))
      throw new Error(`Sway workspace was created before launch: ${lease.workspace}`);
  }

  release(id: string): boolean {
    const lease = this.leases.get(id);
    if (!lease) return true;
    lease.released = true;
    const { visible, windows } = this.snapshot();
    const name = lease.workspace.toLowerCase();
    const appId = label(lease.slot);
    if (
      visible.has(name) ||
      windows.some(
        (window) => window.workspace?.toLowerCase() === name || window.label === appId,
      )
    )
      return false;
    this.leases.delete(id);
    return true;
  }
}
