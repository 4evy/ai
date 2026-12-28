import type Gio from "gi://Gio";

export interface ProcessLease {
  id: string;
  owner: string | null;
  process: Gio.Subprocess;
  pid: number;
  unit: string;
  ready: boolean;
  exited: boolean;
  status: number;
  released: boolean;
  cgroup: string | null;
}
