import { dirname, join } from "node:path";
import { paths } from "#farstep/runtime/state";
export const UNIT = "farstep-desktop.service";
export const SWAY_SESSION = "sway-session.target";
const APP = "org.farstep.Farstep.desktop";
export function locations() {
  const p = paths();
  return {
    ...p,
    unit: join(p.config, "systemd/user", UNIT),
    wants: join(p.config, "systemd/user", `${SWAY_SESSION}.wants`, UNIT),
    descriptor: join(dirname(p.data), "applications", APP),
    environment: join(p.state, "desktop.env"),
    swayRules: join(p.config, "farstep", "workspaces.conf"),
    record: join(p.state, "installer.json"),
    current: join(p.data, "current"),
    previous: join(p.data, "previous"),
    roots: join(p.state, "gcroots"),
    lock: join(p.state, "maintenance.lock"),
    preparation: join(p.state, "maintenance.lock", "preparation.json"),
  };
}

export type Locations = ReturnType<typeof locations>;
