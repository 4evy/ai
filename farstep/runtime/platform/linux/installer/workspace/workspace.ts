import { readFile } from "node:fs/promises";
import { join } from "node:path";
import * as v from "valibot";
import { command } from "../command";

const workspaceIsolationSchema = v.looseObject({
  sourceSha256: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/u)),
  backend: v.literal("sway-workspace"),
});

export async function workspaceIsolation(packagePath: string) {
  const result = await command(
    [join(packagePath, "bin/farstep-desktop"), "workspace", "inspect"],
    true,
  );
  if (result.code !== 0)
    return {
      status: "prerequisite" as const,
      reason: result.stderr.trim() || "The Sway workspace broker is not active",
    };
  const active = v.parse(workspaceIsolationSchema, JSON.parse(result.stdout));
  const installedSource = await readFile(
    join(packagePath, "share/farstep/native/broker.js"),
    "utf8",
  );
  // Match the digest because minifiers rename and inline SOURCE_HASH
  if (!installedSource.includes(active.sourceSha256))
    return {
      status: "prerequisite" as const,
      reason:
        "Sway is still using previous workspace rules; reload Sway to activate this version",
    };
  return { status: "ready" as const, backend: active.backend };
}
