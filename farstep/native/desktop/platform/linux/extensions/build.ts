import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { attempt, run } from "@ai/runtime/effect/effect";
import { object } from "@optique/core/constructs";
import { formatMessage } from "@optique/core/message";
import { withDefault } from "@optique/core/modifiers";
import { parseSync } from "@optique/core/parser";
import { option } from "@optique/core/primitives";
import { choice, string } from "@optique/core/valueparser";
import { Effect } from "effect";
import { type Bundle, broker, ready } from "./bundles";
import { RULES_FILENAME, rules } from "./native/rules";

const source = dirname(fileURLToPath(import.meta.url));
const parsed = parseSync(
  object({
    out: withDefault(option("--out", string()), "dist/extensions"),
    bundler: withDefault(option("--bundler", choice(["bun", "vite"] as const)), "bun"),
  }),
  process.argv.slice(2),
);
if (!parsed.success) throw new Error(formatMessage(parsed.error));
const destination = resolve(parsed.value.out);

const bunBundle = Effect.fnUntraced(function* ({ entry }: Bundle) {
  const result = yield* attempt(
    () =>
      Bun.build({
        entrypoints: [join(source, entry)],
        target: "browser",
        format: "esm",
        minify: true,
        external: ["gi://*"],
      }),
    { awaitOnInterrupt: true },
  );
  const output = result.outputs[0];
  if (!result.success || !output)
    return yield* Effect.fail(new AggregateError(result.logs, `Cannot build ${entry}`));
  return yield* attempt(() => output.text());
});

const viteBundle = Effect.fnUntraced(function* (spec: Bundle) {
  const { build } = yield* attempt(() => import("vite"));
  const { bundleConfig } = yield* attempt(
    () => import("../../../../../../tools/scripts/vite/desktop.ts"),
  );
  const result = yield* attempt(() => build(bundleConfig(spec)), {
    awaitOnInterrupt: true,
  });
  const output = Array.isArray(result) ? result[0] : result;
  if (!output || "on" in output)
    return yield* Effect.fail(new Error(`Unexpected build result for ${spec.entry}`));
  const chunks = output.output.filter((output) => output.type === "chunk");
  if (chunks.length !== 1 || !chunks[0])
    return yield* Effect.fail(new Error(`Expected one bundle for ${spec.entry}`));
  return chunks[0].code;
});

const bundle = parsed.value.bundler === "bun" ? bunBundle : viteBundle;
await run(
  Effect.gen(function* () {
    const readyCode = yield* bundle(ready);
    const brokerCode = yield* bundle(broker);
    if (!brokerCode.includes("@SOURCE_HASH@"))
      return yield* Effect.fail(
        new Error("Missing source hash placeholder in Sway broker"),
      );
    const hash = createHash("sha256")
      .update(brokerCode)
      .update(readyCode)
      .update(rules(""))
      .digest("hex");
    yield* attempt(() => mkdir(join(destination, "native"), { recursive: true }), {
      awaitOnInterrupt: true,
    });
    yield* attempt(
      () =>
        Promise.all([
          Bun.write(join(destination, ready.output), readyCode),
          Bun.write(
            join(destination, broker.output),
            brokerCode.replaceAll("@SOURCE_HASH@", hash),
          ),
          Bun.write(join(destination, "native", RULES_FILENAME), rules(hash)),
        ]),
      { awaitOnInterrupt: true },
    );
  }),
);
