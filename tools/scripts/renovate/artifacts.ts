import { updateSkylight } from "./checksums";
import { run, syncNixDependencies } from "./process";

const changed = new Set(
  (await run(["git", "diff", "HEAD", "--name-only"])).split("\n"),
);

if (changed.has("apps/omp/runtime/source.json"))
  await run(["bun", "tools/scripts/omp/update.ts"]);
if (changed.has("farstep/runtime/sky/runtime/pins.json")) await updateSkylight();

await run(["bun", "install", "--ignore-scripts"]);
for (const directory of [
  "farstep/dependencies",
  "tools/nix/javascript/compiler",
  "tools/runtime",
  "tools/scripts/dependencies",
  "apps/omp/runtime/upstream",
]) {
  await run(["bun", "install", "--cwd", directory, "--ignore-scripts"]);
}

await syncNixDependencies(run);

// Renovate strips shell variables such as PKG_CONFIG_PATH from child tasks
await run(["nix", "develop", "--command", "bun", "run", "check"]);
