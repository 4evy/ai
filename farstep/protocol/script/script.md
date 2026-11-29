# script

## script

Run TypeScript once on the target. Pass external data through `params`, not
nested shell strings. Built-ins: `cmd`, `Env`, `Config`, `ConfigProvider`,
`Redacted`, `Query`, `Effect`, `Stream`, `Schema`, `CommandError`, `$`, `zx`,
and `params`. Bare `effect` and `effect/*` imports resolve to the pinned
library.

Prefer `cmd.run(argv, options)` with literal string arguments. `run` and `pipe`
return `CommandResult`: separate `stdout`/`stderr`, exact
`stdoutBytes`/`stderrBytes`, `exitCode`, `signal`, and `duration`; no zx
parsers. For stdout alone, `cmd.text` preserves whitespace, `cmd.bytes` returns
a `Uint8Array`, `cmd.json` ignores stderr, and `cmd.lines` accepts
`{ delimiter: "\0" }`.

Options include `cwd`, `env`, `stdin`, `stdout`, `stderr`, `signal`, zx
`timeout`, `verbose`, `quiet` and `okExitCodes` (default `[0]`).
`stdin` defaults to `"ignore"` and accepts `"inherit"`, `{ text: string }`,
`{ bytes: Uint8Array }`, `{ file: path }` or `{ stream: readable }`.
`stdout`/`stderr` default to `"capture"` and accept `"ignore"`, `"inherit"`,
`{ file: path, append?: boolean }` or `{ stream: writable }`. Paths use the
effective cwd. Output files overwrite unless appended. Node and Web byte
streams stay caller-owned: the driver neither closes nor destroys them and
drains writes before completion or cancellation settles.

Uncaptured channels return empty text and bytes. Text, byte, JSON, line, and
query helpers reject redirected stdout before side effects. File and inherited
stdio bypass capture; `captureBytes` limits generic piped streams and
intermediate pipeline output.

`cmd` inherits an environment snapshot. `cmd.with(options)` derives a context
without changing `process.env` or global cwd. Relative cwd uses the current
context. Readonly `cmd.cwd` and `cmd.env` expose its absolute cwd and immutable
environment plan.

A literal `env` patches the plan (`null` unsets); an `Env` replaces it. Start
with `Env.inherit()`, `Env.clean()`, or `Env.only(names)`. Chain `set(record)`,
`unset(...names)`, `prependPath(...paths)`, `appendPath(...paths)`, and
`dotenv(...paths)`. Plans snapshot inputs and apply operations in order. Clean
shells can create their own variables.

`dotenv` reads literal target files relative to effective cwd on each
resolution, without evaluation or expansion. Top-level `envFiles` sources
shell scripts relative to saved cwd regardless of job cwd. Plans hide values
in inspection and JSON. Source, params, and launch `env` remain launch
arguments; load secrets from target files.

`cmd.config(Config.all({ port: Config.Number('PORT') }))` validates the scoped
environment. Native `Config.String`, `Config.Number`, `Config.Boolean` and
`Config.Redacted` preserve inferred types, including native Redacted values.
`cmd.effect.config` returns the corresponding Effect.

Query JSON arrays with `cmd.query.json(argv, { schema })`, stream JSONL with
`cmd.query.jsonl`, or stream text with `cmd.query.lines`. Schemas infer row
types; omitting one gives unknown, not an unchecked cast. Compose `where`,
`select`, `pick`, `mapEffect`, `flatMap`, `groupBy`, `join`, `leftJoin`,
`distinctBy`, `orderBy`, and `take`. Execute with `collect()`, `reduce()`, or
`sum()`. Each consumption runs anew without caching or retries. `take` releases
its producer early. Grouping, sorting, and accurate sums buffer input; joins
buffer their right side.

`cmd.effect.run/text/bytes/json/lines/pipe/config` return native Effects for
`Effect.gen`, typed named/tuple `Effect.all`, timeouts, and service provision.
`cmd.execute(effect)` supplies the context's native ConfigProvider.
`query.stream` and `query.effect` support native Stream and Effect composition.
Use `mapEffect(fn, { concurrency })` to enrich rows. Failures retain
`CommandError` and `SchemaError` tags.

`cmd.pipe([argv1, { argv: argv2, options }], commonOptions)` checks each
stage and returns the last result. Apply context defaults, common options,
then stage options. Each stage controls cwd, env, timeout, and accepted
statuses. Common stdin reaches only the first stage, stdout only the last,
stderr every stage. The pipeline rejects downstream explicit stdin and
nonfinal redirected stdout before spawning.

`cmd.map(items, async (item, index, signal) => ..., { concurrency })` preserves
input order and drains started work on failure. Pass its signal to commands for
cooperative cancellation. Effect manages concurrency and cancellation without
retrying commands.

Use raw zx `$` templates for shell syntax or advanced streams. Unlike
`cmd.json`, zx `.json()` also parses stderr. Use `console.log` for result
stdout and `console.error` for progress. Await every helper and command;
uncaught failures fail the job.

Use `script`, not shell-string commands or command trees. Maximum source size:
{{SOURCE_KIB}} KiB
