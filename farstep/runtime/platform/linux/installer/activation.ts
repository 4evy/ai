import { hash as digest, randomUUID } from "node:crypto";
import { lstat, readFile, rm } from "node:fs/promises";
import { basename, dirname, isAbsolute, join } from "node:path";
import { run } from "@ai/runtime/effect/effect";
import { render } from "@ai/values/template/template";
import { Effect, Schedule } from "effect";
import * as v from "valibot";
import { desktopHealthEffect } from "#farstep/runtime/desktop";
import { replaceLink } from "#farstep/runtime/installer/shared";
import { verifyBrokerRuntime } from "#farstep/runtime/jobs/jobs";
import { atomicWrite, exists, paths } from "#farstep/runtime/state";
import { command } from "./command";
import { type Locations, SWAY_SESSION, UNIT } from "./locations";
import type { artifact } from "./packages";
import type { Generation, InstallationRecord, Preparation } from "./schemas";

async function assertDisplay(
  display: string | undefined,
  values: Readonly<Record<string, string>>,
): Promise<void> {
  if (
    !display ||
    !/^[A-Za-z0-9_.-]+$/u.test(display) ||
    display === "." ||
    display === ".."
  ) {
    throw new Error(
      "Desktop prerequisite: a valid user-manager WAYLAND_DISPLAY or explicit waylandDisplay is required",
    );
  }
  const runtime = dirname(paths().runtime);
  const socket = await lstat(join(runtime, display));
  if (!socket.isSocket() || socket.uid !== process.getuid?.())
    throw new Error("Selected Wayland display is not an owned socket");
  if (values.XDG_RUNTIME_DIR !== runtime || !(await exists(join(runtime, "bus")))) {
    throw new Error(
      "Desktop prerequisite: user-manager runtime directory and graphical D-Bus integration are missing",
    );
  }
}

export async function swaySessionActive(): Promise<boolean> {
  const result = await command(
    ["systemctl", "--user", "is-active", SWAY_SESSION],
    true,
  );
  return result.code === 0;
}

export async function desktopEnvironment(waylandDisplay?: string) {
  const swayActive = await swaySessionActive();
  if (!swayActive && waylandDisplay === undefined)
    return { swayActive, environment: "" };

  const manager = (await command(["systemctl", "--user", "show-environment"])).stdout;
  const values = v.parse(v.record(v.string(), v.string()), JSON.parse(manager));
  await assertDisplay(waylandDisplay ?? values.WAYLAND_DISPLAY, values);
  if (swayActive) {
    const path = values.SWAYSOCK;
    if (!path || !isAbsolute(path))
      throw new Error("Desktop prerequisite: the Sway session must export SWAYSOCK");
    const socket = await lstat(path);
    if (!socket.isSocket() || socket.uid !== process.getuid?.())
      throw new Error("Selected Sway IPC socket is not owned by this user");
  }

  return {
    swayActive,
    environment:
      waylandDisplay === undefined ? "" : `WAYLAND_DISPLAY=${waylandDisplay}\n`,
  };
}

export async function healthyDesktop(
  installationId: string,
  version: string,
): Promise<void> {
  try {
    await run(
      desktopHealthEffect(installationId, version).pipe(
        Effect.retry({ times: 29, schedule: Schedule.spaced(100) }),
      ),
    );
  } catch (error) {
    throw new Error(
      "Activated desktop service failed its protocol/identity health check",
      { cause: error },
    );
  }
}

export async function stageDesktopFiles(
  packagePath: string,
  environment: string,
  p: Locations,
): Promise<Map<string, string>> {
  const staged = new Map<string, string>();
  const templates = [
    { source: "farstep-desktop.service.in", destination: p.unit },
    { source: "org.farstep.Farstep.desktop.in", destination: p.descriptor },
  ];
  const replacements = {
    PACKAGE: packagePath,
    ENVIRONMENT_FILE: p.environment.replaceAll("%", "%%"),
  };
  for (const { source, destination } of templates) {
    const content = await readFile(join(packagePath, "share/farstep", source), "utf8");
    staged.set(destination, render(content, replacements));
  }
  staged.set(p.environment, environment);
  const rules = await readFile(
    join(packagePath, "share/farstep/native", basename(p.swayRules)),
    "utf8",
  );
  staged.set(p.swayRules, rules.replaceAll("@PACKAGE@", packagePath));
  return staged;
}

export async function backupFiles(
  files: Iterable<string>,
): Promise<Map<string, string | undefined>> {
  return new Map(
    await Array.fromAsync(
      files,
      async (file) =>
        [
          file,
          (await exists(file)) ? await readFile(file, "utf8") : undefined,
        ] as const,
    ),
  );
}

async function restoreFiles(
  backups: ReadonlyMap<string, string | undefined>,
): Promise<void> {
  for (const [file, content] of backups) {
    if (content === undefined) await rm(file, { force: true });
    else await atomicWrite(file, content);
  }
}

async function generationLinks(
  p: Locations,
  current: Generation | undefined,
  previous: Generation | undefined,
): Promise<void> {
  for (const [path, generation] of [
    [p.current, current],
    [p.previous, previous],
  ] as const) {
    if (generation) await replaceLink(path, generation.packagePath);
    else await rm(path, { force: true });
  }
}

interface ActivationBackup {
  p: Locations;
  backups: ReadonlyMap<string, string | undefined>;
  old: InstallationRecord | undefined;
  oldOwned: boolean;
  preparation: Preparation | undefined;
  wasActive: boolean;
  wasEnabled: boolean;
  generation: Generation;
  installationId: string;
}

export async function rollbackActivation({
  p,
  backups,
  old,
  oldOwned,
  preparation,
  wasActive,
  wasEnabled,
  generation,
  installationId,
}: ActivationBackup): Promise<void> {
  await command(["systemctl", "--user", "stop", UNIT], true);
  if (preparation || !wasEnabled)
    await command(["systemctl", "--user", "disable", UNIT], true);
  await restoreFiles(backups);
  await generationLinks(p, old?.current, old?.previous);
  await command(["systemctl", "--user", "daemon-reload"]);
  if (!preparation && old && oldOwned) {
    if (wasEnabled) await command(["systemctl", "--user", "enable", UNIT]);
    if (wasActive && (await swaySessionActive())) {
      await command(["systemctl", "--user", "start", UNIT]);
      await healthyDesktop(installationId, old.current.version);
    }
  }
  if (generation.manager === "nix") await rm(generation.root, { force: true });
}

export function packageGeneration(
  manifest: Awaited<ReturnType<typeof artifact>>,
  packagePath: string,
  roots: string,
): Generation {
  return {
    manager: "nix",
    packagePath,
    version: manifest.version,
    root: join(roots, randomUUID()),
  };
}

interface DesktopActivation {
  p: Locations;
  staged: ReadonlyMap<string, string>;
  generation: Generation;
  previous: Generation | undefined;
  preparation: Preparation | undefined;
  wasActive: boolean;
  swayActive: boolean;
  installationId: string;
}

export async function activateDesktop({
  p,
  staged,
  generation,
  previous,
  preparation,
  wasActive,
  swayActive,
  installationId,
}: DesktopActivation): Promise<void> {
  if (wasActive) await command(["systemctl", "--user", "stop", UNIT]);
  for (const [file, content] of staged) await atomicWrite(file, content);
  await generationLinks(p, generation, previous);
  await command(["systemctl", "--user", "daemon-reload"]);
  await command([
    "systemctl",
    "--user",
    preparation?.wasEnabled === false ? "disable" : "enable",
    UNIT,
  ]);
  await verifyBrokerRuntime();
  if (swayActive && (preparation?.wasActive ?? true)) {
    await command(["systemctl", "--user", "start", UNIT]);
    await healthyDesktop(installationId, generation.version);
  }
  const record: InstallationRecord = {
    version: 2,
    current: generation,
    ...(previous ? { previous } : {}),
    files: [...staged].map(([path, content]) => ({
      path,
      sha256: digest("sha256", content),
    })),
  };
  await atomicWrite(p.record, `${JSON.stringify(record)}\n`);
}
