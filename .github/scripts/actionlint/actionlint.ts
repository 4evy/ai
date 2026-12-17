import { root, run } from "../run/run.ts";

const workflows = Array.from(
  new Bun.Glob(".github/workflows/*.{yml,yaml}").scanSync({ cwd: root }),
).sort();
if (!workflows.length) throw new Error("No GitHub Actions workflows found");

for (const workflow of workflows) {
  // actionlint 1.7.12 predates $/ self references and concurrency.queue
  const source = (await Bun.file(`${root}/${workflow}`).text())
    .replace(/^([ \t]*(?:- )?uses: )\$\//gm, "$1./")
    .replace(/^ {2}queue: max$/gm, "  cancel-in-progress: false");
  await run(
    ["actionlint", "-color", "-stdin-filename", workflow, "-"],
    new TextEncoder().encode(source),
  );
}
