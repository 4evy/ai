import { readText } from "@ai/toolkit/text/text";
import { recordSchema } from "@ai/values/schema/input";
import { isRecord } from "@ai/values/value/value";
import * as v from "valibot";
import { jsonValueSchema } from "#farstep/protocol/workflow/schemas";

const MAX_SOURCE_BYTES = 49152;
const MAX_PARAMS_BYTES = 16384;
export const DEFAULT_CAPTURE_BYTES = 1024 * 1024;

const parameters = recordSchema(v.string(), jsonValueSchema);

const scriptFields = {
  script: v.pipe(
    v.string(),
    v.minLength(1),
    v.check(
      (source) => Buffer.byteLength(source) <= MAX_SOURCE_BYTES,
      "Script exceeds 48 KiB",
    ),
    v.description(
      readText(new URL("./script.md", import.meta.url), "script", {
        SOURCE_KIB: String(MAX_SOURCE_BYTES / 1024),
      }),
    ),
  ),
  params: v.pipe(
    v.optional(
      v.pipe(
        v.custom<v.InferInput<typeof parameters>>(
          isRecord,
          "Expected JSON parameters object",
        ),
        v.check((params) => {
          checkScriptInput({ params });
          return true;
        }),
        v.metadata({ jsonSchemaInput: parameters }),
        parameters,
      ),
    ),
    v.description(
      "JSON parameters available as params in the target script; at most 16 KiB and 32 nesting levels",
    ),
  ),
  captureBytes: v.pipe(
    v.optional(
      v.pipe(v.number(), v.safeInteger(), v.minValue(1), v.maxValue(16 * 1024 * 1024)),
    ),
    v.description(
      "Maximum combined stdout/stderr buffered by each zx command; default 1 MiB; exceeding it fails the job",
    ),
  ),
};
export const scriptInputSchema = v.strictObject(scriptFields);

// Keep the runner's wire payload TypeScript-only. Shell commands use the
// broker's ordinary application and argv, never a generated script
export const executionFields = {
  command: v.optional(
    v.pipe(
      v.string(),
      v.excludes("\0", "NUL is not allowed"),
      v.check((source) => source.trim().length > 0, "Command must not be blank"),
      v.check(
        (source) => Buffer.byteLength(source) <= MAX_SOURCE_BYTES,
        "Command exceeds 48 KiB",
      ),
      v.description(
        "Run shell source directly (Bash by default), up to 48 KiB. Supply exactly one of command or script.",
      ),
    ),
  ),
  ...scriptFields,
  script: v.optional(scriptFields.script),
};

const executionInput = v.strictObject(executionFields);
type Execution = v.InferOutput<typeof executionInput>;
type Source =
  { command: string; script?: undefined } | { script: string; command?: undefined };

export function withExecution<const S extends v.GenericSchema<unknown, Execution>>(
  schema: S,
) {
  return v.pipe(
    schema,
    v.metadata({ jsonSchemaInput: schema }),
    v.check(
      (input: v.InferOutput<S>) =>
        input.command === undefined ||
        (input.params === undefined && input.captureBytes === undefined),
      "params and captureBytes require script; pass shell values through env",
    ),
    v.guard(
      (input: v.InferOutput<S>): input is v.InferOutput<S> & Source =>
        (input.command === undefined) !== (input.script === undefined),
      "Supply exactly one of command or script",
    ),
  );
}

export const executionInputSchema = withExecution(executionInput);

// Bound nesting before the recursive JSON schema visits external parameters
export function checkScriptInput(input: unknown): void {
  if (typeof input !== "object" || input === null) return;
  if (!("params" in input) || input.params === undefined) return;
  const pending = [{ value: input.params, depth: 0 }];
  const seen = new WeakSet<object>();
  while (pending.length) {
    const current = pending.pop();
    if (!current || typeof current.value !== "object" || current.value === null)
      continue;
    if (current.depth > 32 || seen.has(current.value))
      throw new Error(
        "Parameters must be an acyclic JSON value with at most 32 nesting levels",
      );
    seen.add(current.value);
    for (const value of Object.values(current.value))
      pending.push({ value, depth: current.depth + 1 });
  }
  if (Buffer.byteLength(JSON.stringify(input.params)) > MAX_PARAMS_BYTES)
    throw new Error("Parameters exceed 16 KiB");
}
