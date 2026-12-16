import { isRecord } from "@ai/values/value/value";
import * as v from "valibot";

export const shellArguments = {
  resolveCommand: (args: unknown) => {
    if (!isRecord(args)) return undefined;
    if (typeof args.command === "string") return args.command;
    return typeof args.script === "string" ? args.script : undefined;
  },
  resolveCwd: (args: unknown) =>
    isRecord(args) && typeof args.cwd === "string" ? args.cwd : undefined,
};

export function commandFields() {
  return {
    connection: v.pipe(v.string(), v.minLength(1)),
    command: v.pipe(v.string(), v.minLength(1)),
    cwd: v.optional(v.string()),
  };
}
