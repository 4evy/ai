export type Copy = { from: string; to: string; optional?: boolean };
type Settings = {
  roots?: string[];
  entries?: string[];
  exclude?: string[];
  copies?: Copy[];
  remove?: string[];
};

export const projectSettings: Record<string, Settings> = {
  ".": {
    roots: [
      "apps/browser",
      "apps/codex",
      "apps/claude",
      "apps/opencode",
      "config/settings",
      "tools/scripts",
    ],
    entries: [
      "apps/browser/{chromium,firefox}/*.ts",
      "apps/codex/codex.ts",
      // Preserve Codex exports imported by ChatGPT across project builds
      "apps/codex/lib/**/*.ts",
      "apps/claude/claude.ts",
      "apps/opencode/opencode.ts",
      "config/settings/generate/generate.ts",
      "tools/scripts/format/format.ts",
      "tools/scripts/cli/cli.ts",
      "tools/scripts/omp/{update,runtime/{runtime,launch},patches/patches}.ts",
      "tools/scripts/sky/{sky,update}.ts",
      "tools/scripts/renovate/artifacts.ts",
      "tools/scripts/rust/rust.ts",
      "tools/scripts/setup/{setup,automatic}.ts",
    ],
  },
  "apps/chatgpt": {
    entries: [
      "apps/chatgpt/{launcher,configure/configure,plugins/plugins,policy/policy,repl/repl}.ts",
    ],
  },
  "apps/omp": {
    exclude: ["apps/omp/runtime/overlays/**"],
    copies: [
      {
        from: "apps/omp/runtime/upstream/package.json",
        to: "apps/omp/runtime/upstream/package.json",
      },
      {
        from: "apps/omp/runtime/upstream/bun.lock",
        to: "apps/omp/runtime/upstream/bun.lock",
      },
    ],
    // OMP loads index.ts before index.js when both files exist
    remove: ["apps/omp/extensions/*/index.ts"],
  },
  farstep: {
    entries: [
      "farstep/runtime/main.ts",
      "farstep/runtime/jobs/script/script.ts",
      "farstep/runtime/jobs/broker/main.ts",
      "farstep/runtime/jobs/workflow/worker.ts",
      "farstep/runtime/sky/linux/service.ts",
    ],
    copies: [
      { from: "farstep/dist/extensions", to: "farstep/extensions" },
      { from: "farstep/sky", to: "farstep/sky" },
    ],
  },
};
