import { hash } from "node:crypto";
import { lstat, readFile, readlink, realpath } from "node:fs/promises";
import { dirname } from "node:path";
import { exists } from "#farstep/runtime/state";
import { locations } from "./locations";
import type { Generation, InstallationRecord } from "./schemas";

async function assertFile(
  file: string,
  expected: InstallationRecord["files"][number] | undefined,
): Promise<void> {
  if (!(await exists(file))) {
    if (expected) throw new Error(`Owned installation file is missing: ${file}`);
    return;
  }
  const info = await lstat(file);
  if (
    !expected ||
    !info.isFile() ||
    info.uid !== process.getuid?.() ||
    hash("sha256", await readFile(file)) !== expected.sha256
  )
    throw new Error(`Refusing to replace unrelated or modified file: ${file}`);
}

async function assertLink(
  link: string,
  generation: Generation | undefined,
): Promise<void> {
  if (!(await exists(link))) {
    if (generation) throw new Error(`Owned installation link is missing: ${link}`);
    return;
  }
  if (
    !generation ||
    !(await lstat(link)).isSymbolicLink() ||
    (await readlink(link)) !== generation.packagePath
  )
    throw new Error(`Refusing to replace unrelated installation link: ${link}`);
}

export async function assertOwned(
  record: InstallationRecord | undefined,
): Promise<void> {
  const p = locations();
  const managedFiles = [p.unit, p.descriptor, p.environment, p.swayRules];
  const inventory = new Map(record?.files.map((file) => [file.path, file]));
  if (
    record &&
    (record.files.length !== managedFiles.length ||
      managedFiles.some((file) => !inventory.has(file)))
  )
    throw new Error(
      "Invalid installer file inventory; uninstall earlier releases with their original package",
    );
  for (const file of managedFiles) await assertFile(file, inventory.get(file));
  for (const [link, generation] of [
    [p.current, record?.current],
    [p.previous, record?.previous],
  ] as const)
    await assertLink(link, generation);
  if (
    (await exists(p.wants)) &&
    (!record ||
      !(await lstat(p.wants)).isSymbolicLink() ||
      (await realpath(p.wants)) !== (await realpath(p.unit)))
  )
    throw new Error(`Refusing unrelated Sway session unit link: ${p.wants}`);
  for (const generation of [record?.current, record?.previous]) {
    await assertGcRoot(generation, p.roots);
  }
}
async function assertGcRoot(
  generation: Generation | undefined,
  roots: string,
): Promise<void> {
  if (generation?.manager !== "nix") return;
  if (
    dirname(generation.root) !== roots ||
    !(await lstat(generation.root)).isSymbolicLink() ||
    (await readlink(generation.root)) !== generation.packagePath
  )
    throw new Error(
      "Installer GC root ownership does not match its recorded generation",
    );
}
