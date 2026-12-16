# Run commands on a local or SSH target

Use {{runTool}} for one job, {{batchTool}} for dependent steps, and
{{jobTool}} to observe the returned handle. Commands run on the target; files,
environment variables, and executable paths belong to that machine.

## Run one command

1. Omit `target` for local work; for SSH, supply a saved {{connectTool}} ID.
   Set `cwd` to the project directory and use the project's environment and task
   runner.
2. Pass shell source in `command`. Bash is the default; set `shell:"zsh"`
   for Zsh. Use `env` for external values and double-quote their expansions.
3. Use `pty:false` for separate stdout and stderr or parsed output. Set
   `timeout` for the execution deadline; `waitSeconds` (0–{{runWaitMaximum}})
   limits only the initial observation. Save the returned job handle.

{{shellCommand}}

The selected shell runs the command directly after environment setup. Output
streams to the job. Pipelines use `pipefail`; use `&&` between commands that
depend on success. A failing command does not automatically stop a sequence.
The shell's exit status is the job's exit status.

### Use TypeScript instead

For literal argument arrays or structured processing, supply `script` instead
of `command`. Only scripts accept `params` and `captureBytes`. For example,
search for literal text in a file:

{{literalSearch}}

Replace the text and path. `rg` exits 0 for a match, 1 for no match, and 2 for
an error. `cmd.run` accepts only 0 unless you specify `okExitCodes`. Accepting
1 here doesn't mask signals, launch failures, or capture overflow.

`cmd.run` returns `stdout`, `stderr`, exact `stdoutBytes` and `stderrBytes`,
`exitCode`, `signal`, and `duration`. Use `cmd.text` for untrimmed stdout:

{{argumentVector}}

Each array element is one argument. Spaces, quotes, `$`, and `|` are literal.
Protect paths starting with `-` with the program's `--` convention or a `./`
prefix. Interpolated `~` doesn't expand; use `process.env.HOME` or an absolute
target path.

### Choose the shell environment

- **`environment:"shared"` (default):** load the target's shared shell setup;
  fail if it's missing or fails.
- **`environment:"inherit"`:** preserve permitted caller variables locally
  (including an activated toolchain), or the gateway environment over SSH.

`login:true` loads startup files first. Farstep then sources `envFiles` in
order with auto-export and applies literal `env` overrides (`null` unsets).
`envFiles` paths use the **saved target cwd**, even if the job changes `cwd`:

{{environmentPaths}}

Replace the example paths with yours. Check executable paths and versions
after changing environment or host. Launch arguments retain source, `params`,
and `env`; load secrets from target files instead.

### Write the script

Farstep runs the script once with bundled Bun. Use top-level `await`, loops,
and functions. Bun transpiles TypeScript without typechecking. `cmd`, `Env`,
`Config`, `ConfigProvider`, `Redacted`, `Query`, `Effect`, `Stream`, `Schema`,
`CommandError`, `$`, `zx`, and `params` are available without imports. Helpers
run on the target without another SSH round trip.

Built-ins, absolute target module paths, and the pinned `effect`, `effect/*`,
and `zx` imports work. Relative imports resolve from a private temporary script
directory, not the job `cwd`. Farstep doesn't install dependencies.

Prefer `cmd` for literal commands. For shell syntax, use zx `$` and
interpolate values instead of quoting them yourself. The launch shell loads
the environment once. Each zx command uses verified Bash (`--noprofile
--norc`) or Zsh (`-f`) with `set -euo pipefail`. Exports carry over; aliases,
shell-local functions, and options don't. Unawaited zx commands fail the
script and stop those commands. Use `try/finally` for normal cleanup, not to
guarantee cleanup after hard termination.

If the harness exposes only a JSON device, build one argument object and use
`JSON.stringify` once. Don't nest quoted JSON, TypeScript, and shell commands
or launch a second wrapper process. The execution target stays the same.

## Read input and capture results

Choose a helper for the result you need:

- `cmd.text` returns stdout unchanged; `cmd.bytes` returns a `Uint8Array`.
- `cmd.json` parses stdout, not stderr. For a raw zx result, use
  `JSON.parse(result.stdout)`; zx `.json()` and `.lines()` mix both channels.
- `cmd.lines` handles LF/CRLF, preserves interior blank lines, and removes
  one final terminator. Empty stdout yields `[]`. Use `{ delimiter: "\0" }`
  for NUL-delimited paths.

Feed text or exact bytes through `stdin`, for example:

{{commandInput}}

Put multiline text, regular expressions, SQL, and nested source in `params`.
For example, `cmd.run(['python3', '-'], { stdin: { text: params.source } })`
sends source through stdin. Keep progress on stderr (`console.error`) and
results on stdout (`console.log`):

{{stdoutJson}}

The helpers return data without printing it. `verbose:true` streams command
stdout and diagnostics; keep it out of parsed JSON/JSONL results. `quiet:true`
suppresses diagnostics without removing captured stderr.

### Redirect streams or use a terminal

| Channel            | Default     | Other destinations or sources                                                 |
| ------------------ | ----------- | ----------------------------------------------------------------------------- |
| `stdin`            | `"ignore"`  | `"inherit"`, `{ text }`, `{ bytes }`, `{ file }`, `{ stream: readable }`      |
| `stdout`, `stderr` | `"capture"` | `"ignore"`, `"inherit"`, `{ file, append?: boolean }`, `{ stream: writable }` |

File paths use the effective command cwd. Output files overwrite unless
`append: true`. Farstep borrows Node or Web byte streams and input byte views
until the command settles; it doesn't close caller streams. Writes drain
before completion or cancellation; a stalled writer can delay cancellation
until the broker deadline.

Only captured channels populate result text and byte fields. Helpers that
read stdout (`text`, `bytes`, `json`, `lines`, and queries) reject redirection
before opening files or spawning the command.

For a terminal, set `pty:true` and run the program directly with `command`.
In a script, inherit all three channels with `cmd.run` or
`await $({ stdio: "inherit" })`. Inherited output goes directly to the
terminal, not zx capture. Read "interactive" before sending input. The
deadline, cancellation, and lifetime (`session` or `persist`) cover the
script and its children. Hard termination may leave the temporary directory.

### Set capture limits

`captureBytes` limits combined stdout and stderr **per command** (default
{{captureMiB}} MiB). Overflow stops the command and fails the job even with
`nothrow` or a caught error. Direct file descriptors and inherited stdio
bypass memory capture; generic pipes still count. Retaining many results can
still exhaust script memory.

Job `output.maxBytes` limits the preview (up to 64 KiB);
`output.maxCaptureBytes` limits the retained artifact (up to 16 MiB).
Neither limits script memory. See the schema for source and parameter limits.

## Configure a group of commands

`cmd` starts with a snapshot of the target's environment and cwd. Use
`cmd.with({ cwd, env, ... })` for an independent context; it doesn't change
global cwd or `process.env`. Relative paths resolve against the context cwd.
`cmd.cwd` and `cmd.env` expose the absolute cwd and immutable environment plan.

An `env` record patches the plan (`null` unsets); an `Env` replaces it.
Start with `Env.inherit()`, `Env.clean()`, or `Env.only(names)`. Chain `set`,
`unset`, `prependPath`, `appendPath`, and `dotenv` in the intended order.
The plan snapshots its inputs; each method returns a new plan. A clean
environment is not a sandbox: the shell can create variables.

Use scoped `dotenv` to read literal data on each resolution. Paths use the
effective command cwd. Unlike launch `envFiles`, it neither executes shell
code nor expands variables. Plan inspection and serialization hide values but
can't hide secrets supplied in launch arguments.

Validate values against the same environment with Effect Config:

{{environmentConfig}}

Use a target directory with `.env` entries for `SERVICE_NAME`, numeric
`PORT`, boolean `DEBUG`, and `API_TOKEN`. The native `Config.String`,
`Config.Number`, `Config.Boolean`, and `Config.Redacted` constructors preserve
types; the example never prints the token. `cmd.config(...)` returns a
Promise; `cmd.effect.config(...)` returns an Effect. `cmd.execute(effect)`
provides the context's ConfigProvider.

## Pipe commands or limit concurrency

`cmd.pipe` connects stages, waits for all of them, and returns the last
`CommandResult`. It checks every exit status, including broken-pipe status
when a consumer exits early. List expected statuses explicitly.

{{pipeline}}

The example needs `cat`, `gzip`, and a target `./input.bin`. It overwrites
`./input.bin.gz`, appends diagnostics to `./compression.log`, and checks the
archive using binary stdin.

Each stage is an argv array or `{ argv, options }`. Precedence is context
defaults, common options, then stage options. Options include `cwd`, `env`,
`stdin`, `stdout`, `stderr`, `signal`, zx `timeout` (such as `"5s"`),
`verbose`, `quiet`, and `okExitCodes`.

- Common stdin applies only to the first stage, stdout to the last, and
  stderr to all. Explicit downstream stdin or redirected intermediate stdout
  fails before spawning. Intermediate output counts toward stage limits.
- Helper timeouts apply per process. Use the run or batch timeout for an
  overall deadline. Signals interrupt native Effects, including environment
  loading. A common signal cancels every stage despite stage-specific signals.

For independent items, `cmd.map(items, callback, { concurrency })` preserves
input order. Choose a positive safe integer. Pass the callback's `signal` to
each command. On failure, the map stops scheduling and waits for started
callbacks. It accepts a signal or inherits the scoped signal. It never retries
callbacks or commands:

{{packageLoop}}

Replace the package paths. Serialize work that shares mutable resources.
For serial execution, use an ordinary loop:

{{parsedScript}}

## Query typed or streaming output

Use `cmd.query.json` for an array, `cmd.query.jsonl` for live JSONL (blank
lines ignored), or `cmd.query.lines` to parse LF/CRLF stdout yourself.
Supply `{ schema }` to validate each row and infer its type. Without a
schema, rows are `unknown`. Compose first: each `collect()`, `reduce()`, or
`sum()` starts a new execution. To reuse one result, collect once and pass
the array to `Query.from`.

{{typedQuery}}

- **Transform rows:** `where` with a type guard narrows a union; `select` maps
  a row; `pick(...keys)` checks column names. `flatMap` expands a row into a
  Query; `decode` applies a schema. Other sources include
  `Query.from(iterable)`, `Query.fromEffect(effectOfIterable)`, and
  `Query.fromStream(stream)`.
- **Group and join:** `groupBy` yields `{ key, rows }` in first-key order.
  `join` is an inner hash join; `leftJoin` passes `undefined` for a missing
  right row. Both preserve left order, expand duplicate right keys, and use
  Map equality without string coercion. `orderBy` accepts a comparator.
- **Bound memory:** `reduce(() => initialState, fold)` aggregates
  incrementally. Grouping, sorting, and `sum(selector)` (accurate sums with
  `Math.sumPrecise`) buffer inputs. Joins buffer the right input; `distinctBy`
  retains distinct keys. Put `take` before an operator that buffers rows.

With a live producer, `take` releases its process after enough rows arrive:

{{liveQuery}}

Early termination doesn't establish the producer's eventual exit status.
Fully consumed command queries check status after stdout EOF. Even filtered
rows count toward `captureBytes`.

### Compose native Effects and Streams

`cmd.effect.run`, `text`, `bytes`, `json`, `lines`, `pipe`, and `config`
return lazy native Effects. Use `Effect.gen`, named or tuple `Effect.all`,
timeouts, service provision, and error recovery. `cmd.execute(effect,
{ signal })` supplies the scoped ConfigProvider and preserves native failures:

{{effectQueries}}

`query.stream` exposes a `Stream<A, E, R>` for all native Stream operators.
`query.effect` collects an `Effect<A[], E, R>`. Use
`query.mapEffect(row => effect, { concurrency: 4 })` to preserve row order,
or set `unordered: true`.

Recover command failures with `Effect.catchTag('CommandError', handler)`.
Inspect `phase`, `argv`, `exitCode`, `signal`, `stdout`, `stderr`, and
`cause`. Schema failures identify invalid fields and remain `SchemaError`.
Provide any services required by Effect or Query schemas before execution;
Promise `cmd.json` accepts only service-free schemas.

Types preserve schema inference, predicate narrowing, const-key projections,
join-key checks, and error/service requirements. Bundled Bun supports the
ES2026 `Map.getOrInsertComputed` and `Math.sumPrecise` APIs used by Query.
TypeScript declarations alone don't provide runtime support.

## Run dependent steps

Use {{batchTool}} for broker-owned steps. Here `check` and `build` can run
independently after `fetch`:

{{dependentBatch}}

1. Assign unique step IDs and set `dependsOn` for shared outputs or mutable
   resources. Reference only existing steps; cycles aren't allowed. Set
   a new `requestId` per intended workflow and save it with the arguments.
2. Use non-PTY steps. Set per-step timeouts if needed; the batch timeout
   covers the workflow. Choose `lifetime` for the required behavior after
   disconnect. Step `env` overrides batch `env`; batch `envFiles` load before
   step `envFiles`. Batch paths use the saved target cwd; step paths use batch
   cwd before step `cwd` changes. Use absolute paths if unsure.
3. Choose `onFailure` for independent or already-running work. A failed
   dependency blocks descendants. Dependencies require completion or a
   successful guard skip, not readiness. `creates` skips if an entry exists;
   `removes` skips if absent. Both use command cwd, not locks or freshness.

## Check readiness, results, and recovery

Set `ready` to test the service's actual condition and set a deadline. For
HTTP, supply the URL and expected status as in {{httpReady}}. For a command,
use a read-only probe as in {{commandReady}}: it runs repeatedly until exit 0.
A probe takes its own `command` or `script`, independent of the job source.
On failure inspect the step and cleanup status. Readiness isn't completion.

To parse stdout, set `output:"json"` or `"jsonl"` with `pty:false`. Inspect
{{jobTool}} `status` or `logs` with `step:"ID"`. Start with
`observation.source` and `observation.durableState`: `journal` means durable;
`broker`, `fence`, and `preparation` can reflect in-memory reconciliation.
An `unknown` outcome is not success, even with a stale exit code of 0.

Keep `output.state` and check each field independently:

- `previewState`: inline output is `complete`, `truncated`, or `omitted`.
- `persistenceState`: `complete` means both artifacts were flushed in full;
  `truncated` means retained prefixes only. `failed` or `unknown` cannot
  establish full retention.
- `parsingState`: `complete` permits `value` (JSON) or `records` (JSONL);
  `invalid` means parsing failed; `unavailable` means no value could be
  established. Text uses `not-requested`.

{{parsedOutput}}

`output.stdoutText` is a preview. For omitted details, use the exact
`recovery.inspect` handle and step, or the connection and artifact path in
`recovery.artifacts[].read`. An `oversized` preview can have a complete
artifact. Check each artifact's `bytes`, `retainedBytes`, and `truncated`;
missing metadata doesn't prove retention. A truncated artifact cannot recover
its missing suffix. Don't rerun a producer to recover output.

After transport loss, inspect the handle or reconnect and repeat the original
`requestId` and arguments in the same scope and helper installation. Changed
arguments fail; a new ID starts new work. Read "jobs" for lifetime and input
recovery.
