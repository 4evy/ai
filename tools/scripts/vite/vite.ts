import { readFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { mergeConfig, type Plugin, type UserConfig } from "vite";
import { modes } from "./options.ts";
import { files, type Project, projects, repo } from "./projects.ts";

function resources(project: Project, selected: Project[]): Plugin {
  return {
    name: "runtime-resources",
    async generateBundle(_options, bundle) {
      const modules = Object.values(bundle).flatMap((output) =>
        output.type === "chunk" ? Object.keys(output.modules) : [],
      );
      const owners = selected.filter(
        (owner) =>
          owner === project ||
          modules.some((id) =>
            owner.roots.some((root) => relative(repo, id).startsWith(`${root}/`)),
          ),
      );
      for (const file of new Set(owners.flatMap((owner) => files(owner.resources)))) {
        const absolute = join(repo, file);
        this.addWatchFile(absolute);
        if (bundle[file]) continue;
        this.emitFile({
          type: "asset",
          fileName: file,
          source: await readFile(absolute),
        });
      }
    },
  };
}

function componentImports(directory: string, owns: (file: string) => boolean): Plugin {
  const prefix = `#${directory}/`;
  return {
    name: "runtime-component-imports",
    enforce: "pre",
    resolveId(id, importer) {
      if (!importer || !relative(repo, importer).startsWith(`${directory}/`)) return;
      const file = id.startsWith(prefix)
        ? `${directory}/${id.slice(prefix.length)}`
        : id.startsWith(".")
          ? relative(repo, resolve(dirname(importer), id))
          : undefined;
      if (!file?.startsWith(`${directory}/`) || owns(file)) return;
      // The assembled package maps its private imports to the compiled siblings
      return {
        id: prefix + file.slice(directory.length + 1).replace(/\.ts$/, ""),
        external: true,
      };
    },
  };
}

export function runtimeConfig(directory = ".", moduleRoots: string[] = []): UserConfig {
  const selected = projects();
  const project = selected.find((project) => project.directory === directory);
  if (!project) throw new Error(`Unknown Vite project: ${directory}`);
  const component = moduleRoots.length > 0;
  const owns = (file: string) =>
    moduleRoots.some(
      (root) => file === root || `${file}.ts` === root || file.startsWith(`${root}/`),
    );
  const entries = component
    ? files({
        include: moduleRoots.flatMap((root) =>
          root.endsWith(".ts") ? [root] : [`${root}/**/*.ts`],
        ),
        exclude: project.entries.exclude,
      })
    : files(project.entries);
  if (!entries.length) throw new Error(`No Vite entries for ${directory}`);
  const config: UserConfig = {
    root: repo,
    publicDir: false,
    plugins: [
      ...(component ? [componentImports(directory, owns)] : []),
      resources(project, selected),
    ],
    build: {
      ssr: true,
      target: "esnext",
      outDir: resolve(repo, directory, "dist"),
      emptyOutDir: true,
      sourcemap: true,
      reportCompressedSize: false,
      rolldownOptions: {
        input: entries.map((file) => join(repo, file)),
        external: (id) =>
          !id.startsWith(".") &&
          !id.startsWith("/") &&
          !id.startsWith("#") &&
          !id.startsWith("\0"),
        preserveEntrySignatures: "strict",
        output: {
          format: "es",
          entryFileNames: "[name].js",
          chunkFileNames: "[name].js",
          preserveModules: true,
          preserveModulesRoot: repo,
          virtualDirname: `_virtual/${directory === "." ? "root" : directory}`,
        },
      },
    },
  };
  return mergeConfig(config, { build: modes.production });
}
