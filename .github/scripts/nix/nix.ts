import { realpath } from "node:fs/promises";
import { join } from "node:path";
import { choice, run } from "../run/run.ts";

const system = choice("NIX_SYSTEM", [
  "x86_64-linux",
  "aarch64-linux",
  "aarch64-darwin",
]);
const task = choice("TASK", [
  "evaluate",
  "tooling",
  "format",
  "native",
  "native-lint",
  "native-tests",
  "packages",
]);
const shell = ["nix", "shell", "--inputs-from", ".", "--no-update-lock-file"];
const develop = [
  "nix",
  "develop",
  ".#native",
  "--no-update-lock-file",
  "--ignore-environment",
  "--keep",
  "HOME",
  "--keep",
  "CI",
  "--command",
];

switch (task) {
  case "evaluate":
    await run([
      "nix",
      "flake",
      "check",
      "--all-systems",
      "--no-build",
      "--no-update-lock-file",
    ]);
    break;
  case "tooling":
    await run([...shell, "nixpkgs#just", "--command", "just", "check", "just"]);
    await run([
      ...shell,
      "nixpkgs#actionlint",
      "nixpkgs#shellcheck",
      "--command",
      process.execPath,
      "--no-install",
      ".github/scripts/actionlint/actionlint.ts",
    ]);
    break;
  case "format":
    await run([
      "nix",
      "build",
      "--no-link",
      "--no-update-lock-file",
      "--print-build-logs",
      `.#checks.${system}.treefmt`,
    ]);
    break;
  case "native":
  case "native-lint":
  case "native-tests":
    if (task !== "native-tests") {
      await run([process.execPath, "install", "--frozen-lockfile", "--ignore-scripts"]);
      await run([...develop, "just", "check", "rust"]);
    }
    if (task !== "native-lint")
      await run([
        ...develop,
        "bun",
        "--no-install",
        ".github/scripts/native/native.ts",
      ]);
    break;
  case "packages": {
    const temporary = process.env.RUNNER_TEMP;
    if (!temporary) throw new Error("RUNNER_TEMP is required for package builds");
    // Give Nix the whole graph so independent builds can overlap
    const smokePackages = [
      "ai-configs",
      "farstep",
      "ai-javascript",
      "farstep-desktop",
      "farstep-service",
    ];
    const releasePackages = ["ai-tools", "farstep-without-sky"];
    const prefix = join(temporary, "package");
    // Nix numbers out-links by installable, omitting the suffix for index 0
    const outLink = (index: number) => (index === 0 ? prefix : `${prefix}-${index}`);
    await run([
      "nix",
      "build",
      "--no-update-lock-file",
      "--print-build-logs",
      "--out-link",
      prefix,
      ...[...smokePackages, ...releasePackages].map(
        (name) => `.#packages.${system}.${name}`,
      ),
    ]);
    for (const [index, name] of smokePackages.entries()) {
      const artifact = outLink(index);
      if (name === "farstep-desktop" || name === "farstep-service") {
        await run([join(artifact, "bin", name), "--help"]);
      } else if (name === "ai-configs") {
        const manifest = await Bun.file(join(artifact, "manifest.json")).json();
        if (
          manifest?.version !== 1 ||
          !Array.isArray(manifest.files) ||
          !manifest.files.length
        )
          throw new Error("Invalid configuration manifest");
        for (const file of manifest.files) {
          if (typeof file?.path !== "string" || typeof file.private !== "boolean")
            throw new Error("Invalid configuration manifest entry");
          if (!(await Bun.file(join(artifact, file.path)).exists()))
            throw new Error(`Missing configuration artifact: ${file.path}`);
        }
      }
    }
    if (process.env.STAGE_RELEASE_CACHE === "true") {
      const paths = await Promise.all(
        releasePackages.map((_, index) =>
          realpath(outLink(smokePackages.length + index)),
        ),
      );
      await Bun.write(join(temporary, "release-paths"), `${paths.join("\n")}\n`);
    }
    break;
  }
}
