# Setup and development

Run commands from the repository root. Read the relevant implementation before
changing behavior, and take versions from manifests and pins. Keep
implementation details in nearby comments or docstrings, not in this guide.

## Set up and find commands

Use the versions declared by the
[Nix development shell](../tools/nix/dev/dev.nix) and
[package.json](../package.json):

```sh
just dev
just install
```

The [Nix shell](../tools/nix/dev/dev.nix) supplies the development tools. Run a
single command with `just dev just check types`. Without Nix, install the
declared Bun version, Just, and the task's native dependencies, then run
`just install`. Prefer Linux for Linux builds and Nix work, and macOS for Darwin
work.

For native-only work, use `nix develop .#native`. On Darwin, it inherits the
[desktop package's toolchain](../farstep/nix/native/native.nix) and linker settings.
This includes SwiftPM and SDK Swift overlays required by the Rust bridge crates.

For experimental Rust development on Apple silicon and ARM64 Linux, use the
pinned [Blaze release][blaze-release] in `nix develop .#blaze`. The shell adds
missing toolchain records to `~/.blaze/v2/toolchain`. This release has no
x86-64 binary.

From the repository root, check the Rust protocol crate with:

```sh
nix develop .#blaze -c blaze test -p farstep-protocol --workers 2
```

Blaze uses its own compiler. The full workspace check on macOS fails on
Swift bridge build scripts and `rmcp` macro expansions in this release. Use
Cargo for authoritative checks and Nix for release packages.

[blaze-release]: https://redirect.github.com/indexable-inc/blaze/releases/tag/v0.20261127.0

`just install` uses frozen lockfiles without lifecycle scripts. Root workspaces
share `bun.lock`. Distribution manifests under `tools/runtime/`,
`farstep/dependencies/`, and `apps/omp/runtime/upstream/` have separate
lockfiles. Nix uses a separate
[module compiler lockfile](../tools/nix/javascript/compiler/bun.lock).

| Command                                      | Purpose                               |
| -------------------------------------------- | ------------------------------------- |
| `just`                                       | List the recipe tree                  |
| `just help omp patches check`                | Show a recipe's implementation        |
| `just --dry-run nix build farstep --no-link` | Preview a command                     |
| `ai --help` or `ai GROUP --help`             | Discover installed utilities          |
| `bun tools/scripts/cli/cli.ts --help`        | Discover CLI routes from the checkout |

## Choose where a change belongs

Keep machine behavior in Farstep, harness policy and presentation in the app
adapter, deterministic transforms in values, resource ownership in runtime,
and shared tool/MCP semantics in toolkit. Runtime imports values. Toolkit
imports runtime and values. Apps and Farstep may import all three through
their explicit package exports. Shared packages import neither apps nor
Farstep.

| Path                                    | Owns                                                                      |
| --------------------------------------- | ------------------------------------------------------------------------- |
| `packages/values/`                      | Deterministic schemas, error formatting, quoting, templates, UTF-8 bounds |
| `packages/runtime/`                     | Effect lifetimes, OS resources, observability, generic JSONL framing      |
| `packages/toolkit/`                     | Tool contracts and compilation, MCP sessions/serving, guide loading       |
| `apps/omp/extensions/`, `apps/omp/lib/` | OMP tools, session policy, UI, adapters                                   |
| `apps/omp/runtime/`                     | Upstream pin, maintained patches, overlays, generated npm patches         |
| `apps/chatgpt/`                         | App integration, plugins, REPL, computer-use policy                       |
| Other `apps/` directories               | CLI launchers and browser utilities                                       |
| `config/settings/`                      | Declared settings, host discovery, exports                                |
| `tools/`                                | Recipes, maintenance scripts, Nix builds, distribution dependencies       |
| `farstep/protocol/`                     | Shared wire contracts, schemas, limits, receipts                          |
| `farstep/transport/`                    | Framing, connections, desktop RPC, relay                                  |
| `farstep/client/`                       | Discovery, jobs, terminals, files, desktop and Sky clients                |
| `farstep/remote/`, `farstep/skylight/`  | Harness-independent tools and agent guides                                |
| `farstep/runtime/`                      | Machine entry points, jobs, coordination, activation, Sky provisioning    |
| `farstep/native/`                       | Rust protocol, desktop backends, privileged service                       |
| `farstep/packaging/`, `farstep/sky/`    | Platform payloads and generated Sky declarations                          |

Protocol code imports neither clients nor implementations. Clients and runtime
may use transport but do not import each other. Use workspace package exports
across workspaces, and relative imports or workspace aliases within them. Check
[Farstep exports](../farstep/package.json) before adding an entry point.

Group related source files under a feature directory. Name the main file after
the directory: `foo/{foo,bar,boom}.ts`, not `foo-bar.ts` or `fooBar.ts`. Keep
filenames required by tools, published artifacts, or upstream code.

Register subprocess entry points in
[projects.ts](../tools/scripts/vite/projects.ts). The
[Nix package](../farstep/nix/javascript.nix) compiles each component from its
own source roots. For example, a transport edit rebuilds transport and the
assembled package, not protocol or the machine runtime.

[Farstep's Nix JavaScript package](../farstep/nix/javascript.nix) compiles the
wire, client and machine runtime sources separately, then assembles one
package so imports and resource paths stay the same. The app bundle and the
helper both reuse those compiled modules.

Keep workflow scheduling and child lifetimes in the
[`worker`](../farstep/runtime/jobs/workflow/worker.ts). The
[`ledger`](../farstep/runtime/jobs/workflow/ledger.ts) owns execution claiming,
serialized journal writes, recovery and result finalization. Import record types
and storage operations from their owning modules, not the workflow service.

Keep native MCP schemas, tool metadata and response encoding in
[`tools.rs`](../farstep/native/desktop/runtime/src/server/tools.rs). Session
ownership, consent gates and input belong in
[`session.rs`](../farstep/native/desktop/runtime/src/server/session.rs).
Helper negotiation and workspace leases have separate modules alongside them.

The [Rust workspace](../Cargo.toml) groups desktop crates under
`farstep/native/desktop/{api,image,runtime,platform,cli}`. Backend contracts
belong in `api`, bounded PNG processing in `image`, MCP routing in `runtime`,
native implementations in `platform`, and the executable entry point in `cli`.
The independent `farstep/native/systemd/` crate owns systemd commands.

For execution changes, preserve these ownership and recovery rules:

- The job broker owns processes and output. Gateways connect clients to it.
  Persistent jobs can outlive a connection or RPC wait.
- Presence leases do not establish whether an OS process stopped.
- A timeout does not prove an action failed. Query job state or receipts before
  retrying, and never replay commands or desktop input automatically.
- Completion delivery requires acknowledgement of its stable completion ID.
- Desktop input uses frame IDs to reject stale captures. Input acknowledgement
  does not prove the application finished its action.
- Negotiate identity, protocol major, and capabilities before issuing
  operations. Update both Rust and TypeScript wire contracts when changing
  shared fields.
- Require the versioned script API and the verified runner generation before
  launching user code. Helper version and installation identity alone do not
  prove which runner a gateway uses. See
  [runner verification](../farstep/runtime/jobs/script/runner.ts).

### Execution and desktop boundaries

Scripts preserve an explicitly assigned `process.exitCode`. An uncaught error
still fails the script, and an uncaught zx child failure preserves the child's
exit status. Await every zx command before returning.

Helper startup failures fail the connection before protocol traffic starts.
Closing request input still lets the helper flush its final response and exit.
A native PTY setup failure releases the startup wait with the original error
after the broker records the failed job.

Reconnecting restores job routes and completion subscriptions, not the agent's
conversation or model loop. Persistent jobs can survive transport loss. They
do not promise continuation after a supervisor crash or reboot. An interrupted
supervisor can leave the outcome unknown, so inspect the existing handle rather
than launching the operation again.

Workflow inspection reads existing records without creating locks or starting
a broker. Its `observation` separates durable journal state from broker or
start-fence evidence. Missing completion evidence stays unknown, even when
the native root exited successfully. Launch contention waits within a bounded
pre-start budget. Only failures before the start fence can be reported as
definitely not started.

Desktop opening follows the helper's advertised `open` availability. The native
backend still enforces its prerequisites and reports failures with their
original codes and text-input receipts. An isolated workspace is not a security
sandbox or a guarantee of background input. Frame-bound input rejects stale
captures but does not make observation and action atomic.

## Inspect Farstep without starting work

```sh
bun farstep/runtime/main.ts doctor --command bun
bun farstep/runtime/main.ts work list --project "$PWD" --limit 20
```

Installed helpers expose the same routes as `farstep doctor` and
`farstep work list`. Doctor inspects existing state without starting a broker,
loading a shell environment, requesting desktop authorization, or capturing a
screen. Use `--scope SCOPE_ID` to inspect a recorded scope's endpoint.

Work list reads actionable coordination by default. Add `--history` for
completed work, terminal jobs, stale sessions, expired stored claims, and
acknowledged handoffs. Agent snapshots expose the same choice as
`history: true`. Follow `pagination.nextCursor` while `pagination.hasMore`
is true. Without `--project`, work list includes all projects. Each collection
uses the same page offset, and pages are not a frozen snapshot.

Only an initial actionable agent snapshot refreshes native job observations,
bounded to the oldest 100 nonterminal records. Continuations and history
requests read stored state without refreshing the registry again. Live claims
and jobs can keep a disconnected owner relevant. See
[coordination views](../farstep/runtime/coordination/views.ts).

Record age and presence are not process liveness. The output separates recorded
state from current state, which remains unknown without a live observation.
Matching durable completion events identify unacknowledged delivery. An empty
queue does not prove acknowledgment, because an explicit unsubscribe can also
clear it. Handoffs and resource claims remain separate from job-control rights.

## Use Farstep from a shell-based harness

The small JSON CLI shares Farstep's gateway and recovery code without importing
OMP. It needs Bun, Bash, and an activated compatible helper. SSH targets also
need OpenSSH batch authentication. It does not install or activate anything.

```sh
bun run farstep:tools --help
bun run farstep:tools --discover
bun run farstep:tools --state /tmp/farstep-work < request.json
```

`--discover` publishes the validated action schema and existing discoverable
tool metadata. Installed workspace packages also expose `farstep-tools`.
Keep the private state directory between invocations. It pins the helper
installation, execution scope, owner, launch specification, and native job
identity. Launch intent is flushed before execution, and launch names are
single-use. After a lost launch reply, observe the same name instead of
launching again.

For a remote-development workflow, send these actions in order:

1. `connect` with an OpenSSH `target` and absolute `cwd`
2. `launch` with `name`, TypeScript `script`, and
   `ready: {"port": 38475, "host": "127.0.0.1"}`. The service must bind its own
   loopback listener. Jobs persist after the CLI disconnects
3. `observe` with the same `name` from a fresh invocation. `reconnect` verifies
   the saved helper identity without launching work
4. `forward` with the same `name` and `localPort: 38476`, kept running in a
   separate local process. Inspect `http://127.0.0.1:38476` from the Mac
5. `retrieve` with the job `name`, absolute remote `source`, local
   `destination`, and `expectedSha256: null` for a new destination. Supply the
   current destination's SHA-256 to replace it. Transfers verify both ends and
   are limited to regular files of at most 16 MiB
6. `stop` with the same `name`, then observe that the forward exits

Forwarding binds only `127.0.0.1` and follows the owning job's identity and
state. Stopping the forward process releases the listener but does not stop the
service. Job exit or an inspection failure closes the listener and SSH channels.
Retrieval verifies transport integrity, not whether an application has finished
writing its result.

The shell CLI uses `farstep jobs` without a shared registry: its jobs don't
appear in `farstep work list`. OMP passes `--coordination` to publish its
session and job metadata for claims and handoffs. Both modes use the same
broker and verify job identity on reconnect. Upgrade client and helper
together when leaving a release that required coordination for every launch.

## Bound job output without discarding recovery records

Each job bounds pending output persistence to 1 MiB and 256 chunks. Pipe
readers await storage. PTY callbacks cannot wait, so overflow or a storage
failure fails the job and stops its producer instead of silently dropping
output. Completion publication waits for settled output and durable metadata.
Recorded storage diagnostics include queue peaks, rejected bytes, retained
bytes, and failures.

Output rotates through two generations of at most 25 MiB each. Job metadata,
single-use name reservations, pending completions, and action receipts remain
retained indefinitely. Their storage can therefore grow, but rotation does not
discard unresolved outcomes or shorten deduplication.

Durable broker records live under the execution scope's `broker/jobs`
directory. Short-lived sockets, PID files, and tokens remain in the short
runtime directory. Existing runtime job records migrate through synced staging
before the old copy is removed. An explicit supervisor shutdown waits for owned
jobs and output persistence. A killed supervisor still yields an unknown
outcome on recovery rather than adopting surviving processes or replaying work.

## Read Farstep job cards in OMP

Farstep job cards show lifecycle status, exit code, duration, and batch step
results separately from command output. Foreground observation refreshes the
card without consuming the final output. Background completion shows one line
with the outcome, job name, exit code, and elapsed time when available.

The [model-facing result](../apps/omp/extensions/remote/jobs/output.ts) starts
with a JSON metadata line for job identity, lifecycle, observation, readiness,
and output cursors. Workflow and step-output JSON lines follow. Successful
non-PTY runs include stdout, stderr, and retained-file metadata. JSON and JSONL
results expose parsed values or records without repeating raw stdout. Parse
errors retain their raw preview. Large workflow previews report omitted output
explicitly, with full workflow details kept in the card.

Preview, persistence, and parsing states are independent. A clipped preview
can still have a complete retained artifact, and successful execution does not
establish successful parsing. Recovery metadata identifies the existing job,
step, cursor, and artifact. Explicit cursor reads page forward through displayed
bytes instead of repeatedly returning the same tail. Never rerun a producer to
recover omitted output.

An observation timeout does not imply command failure. Readiness wait expiry,
readiness probe failure, incomplete output, and unknown process state remain
distinct. Background completions include their stable completion ID. Processed
input receipts establish broker acceptance, not application acknowledgement.

Use the tool's **Expand** shortcut (**Ctrl+O** by default) to inspect retained
files and job metadata. Parse errors, truncated capture, readiness failures,
and uncertain process state stay visible without expansion. The
[tool presenters](../apps/omp/extensions/remote/jobs/render.ts) feed the same
view to ordinary and native terminals without changing model-facing output.

Expand a completion in the terminal for output and metadata. In
super.engineering's Chat UI, use the `job` tool to inspect the named job. The
chat notice does not contain logs or recovery metadata; the agent still
receives the structured completion.

Farstep management tools and Skylight retain their full arguments in the
result card. Expand **Args** in native terminals, or expand the result in an
ordinary terminal. This does not change the model-facing result.

## Parse TypeScript CLI arguments

Use Optique for CLI options, positional arguments, and subcommands. Follow the
existing [Optique parsers](../farstep/runtime/cli/cli.ts), using `parseSync` or
`runParserSync` and `formatMessage` for errors. Use defaulted greedy
`passThrough` for forwarded arguments so downstream flags and literal `--`
tokens remain intact.

Keep third-party launchers transparent when they do not interpret arguments.
Validate arguments before starting work or changing machine state.

## Compose Effect at runtime boundaries

Use the installed Effect version's source and examples under
`node_modules/effect/src/` and `node_modules/effect/ai-docs/`. Keep pure
transformations, schemas, and host-specific callbacks in their native form.

Compose internal operations before crossing a Promise boundary. Use the shared
[`run`, `attempt`, and `Lifetime`](../packages/runtime/effect/effect.ts)
integration to preserve native errors, cancellation, and tracing. Use
`awaitOnInterrupt` when a native operation must settle before releasing its
resources or reporting cancellation. Keep operation spans sanitized through
`operationEffect`.

Use `Lifetime.acquire` or `acquireEffect` for startup that transfers scoped
resources into a longer-lived owner. Failed or cancelled startup closes the
whole lifetime before returning. Use `run` or `runEffect` for ordinary
operations that must not revoke the owner on failure.

Let scopes own resources with `Effect.acquireRelease` or
`Effect.acquireDisposable`, and scoped fibers own background work. Prefer
Effect's existing stream operators and the shared
[process](../packages/runtime/effect/process/process.ts) and
[file](../packages/runtime/effect/fs/fs.ts) resources over hand-written cleanup.
Choose concurrency explicitly with `Effect.all` or `Effect.forEach`. Do not
add retries around commands, file writes, or desktop input whose outcome may
already have taken effect.

Bridge one-shot native responses with `Effect.callback`. Complete an existing
shared `Deferred` from a synchronous host callback with `Deferred.doneUnsafe`,
without starting a separate Effect runner. Keep owned work as fibers until a
Promise boundary actually needs the result.

Use TypeScript's inferred predicates when filtering optional values instead of
asserting the result type. Use `using` or `await using` for native disposable
resources instead of cleanup-only `finally` blocks. Keep explicit cleanup when
it also enforces publication, rollback, or process-termination ordering.

Bind each job record domain's directory-flush depth once with
[`durableJsonWriter`](../farstep/runtime/state.ts). The shared writer retains
private atomic publication and then flushes directory entries nearest-first.
Immutable workflow reservations still use exclusive hard-link publication.

Acquire MCP clients with
[`McpSession.acquireEffect`](../packages/toolkit/mcp/session/session.ts).
The caller supplies protocol negotiation, while the acquisition scope owns
startup, immediate rollback, and the negotiated session's lifetime.

Compile tool definitions with
[`compileSchemaTool` or `compileEffectTool`](../packages/toolkit/tool/tool.ts).
Host adapters register compiled tools instead of projecting and parsing schemas
again. Name a handler's result type when its progress callback makes inference
circular. Toolkit carries that result type through progress and completion, so
adapters must explicitly map content their host cannot represent.

## Check and format changes

Run checks covering the changed behavior on its target platform. Create or
modify tests only when Evy asks.

| Command                                | Scope                                                   |
| -------------------------------------- | ------------------------------------------------------- |
| `just check types`                     | Root and workspace typechecks                           |
| `just check biome`                     | TypeScript, JavaScript, JSON lint and formatting        |
| `just check architecture`              | Import boundaries, unresolved imports, cycles           |
| `just check dependencies`              | Knip dependency checks                                  |
| `just check patches`                   | OMP runtime and SDK patches, including generated output |
| `just check sky`                       | Sky declarations against local pins                     |
| `just check rust`                      | Rust formatting, minimal features, workspace Clippy     |
| `bun run test`                         | Existing core tests                                     |
| `just check build`                     | Root and workspace builds                               |
| `just check github`, `just check just` | Workflows and recipes                                   |
| `just check powershell`                | PowerShell analysis, run separately                     |
| `just nix eval`, `just nix check`      | Nix evaluation and current-platform checks              |

`just check` runs the root checks, excluding PowerShell and Nix. See
[package.json](../package.json) and [check.just](../tools/just/check/check.just)
for exact commands. For a focused build or typecheck, run `bun run build` or
`bun run typecheck` in the workspace directory.

Use `just fmt` (`nix fmt`) for formatting, or target this guide with:

```sh
just fmt all --no-cache docs/guide.md
```

Markdown uses rumdl with 80-column prose reflow and aligned tables. Run
`rumdl check` after formatting. Treefmt's `--fail-on-change` modifies the
working copy before reporting changes. The flake's `treefmt` check uses a
temporary copy instead.

Edit maintained sources and regenerate their output with the owning command.
Keep build output, credentials, sessions, databases, and personal records out of
the tracked repository.

Keep agent guides in Markdown and render changing facts from their owning
implementation with `{{name}}` placeholders. Use
[`readGuide`](../packages/toolkit/guide/guide.ts) for full guides and
[`readText`](../packages/toolkit/text/text.ts) for named text sections. Keep
`readText` section headings unchanged because callers use them as keys.
Generate request examples with `guideExample` so schemas validate them before
rendering. Derive limits, tool names, and action lists from their source
constants or schemas, not a second set of literals. Keep stable instructions
in prose and link to source files in documents, like this one, that have no
template-rendering step.

## Install and activate

`nix profile add .#ai-tools` installs the launcher bundle. `ai setup` and
`ai update` install upstream CLIs through Bun and prepare OMP's pinned patched
runtime in the user cache. Use `ai update TOOL` for one tool and `--dry-run` to
preview package changes. See [setup.ts](../tools/scripts/setup/setup.ts).

Nix builds use the official NixOS cache. The flake also offers the
[Nix Community cache](https://nix-community.org/cache/) for dependencies not
in the official cache. On a multi-user install, [configure the Nix
daemon][nix-cache] if it does not already allow the cache. The [GitHub Actions
cache](../.github/workflows/nix.yml) is separate and only shares builds
between CI jobs.

[nix-cache]: https://nix.dev/guides/recipes/add-binary-cache.html

Build without installing with `just nix build OUTPUT --no-link`. Outputs include
`ai-tools`, `ai-javascript`, `ai-shared`, `farstep`, `farstep-modules`,
`farstep-javascript`, `farstep-desktop`, `farstep-service`, `farstep-sky`,
`ai-configs`, and `chatgpt`. Linux also exposes `farstep-extensions` and
`farstep-kde-bridge`.

For declarative settings, import `ai.homeManagerModules.default`,
`ai.nixosModules.default`, or `ai.darwinModules.default`. Set
`programs.ai.enable`, then override individual tools as needed. ChatGPT and
Farstep desktop are enabled separately. On nix-darwin, enable
`programs.ai.user.enable` and declare the primary user's home to activate
settings. See [options](../tools/nix/common/common.nix) and the
[Darwin adapter](../tools/nix/darwin/darwin.nix).

Set `programs.ai.package` to replace the launcher bundle and its bundled data
without changing the separately configurable Farstep or ChatGPT packages.

Activation preserves undeclared writable settings. `just config generate` and
`just config export` stage settings for inspection, not activation.

The [browser policy](../config/settings/settings.nix) also exports
`.codex/browser/config.toml`. It preauthorizes raw CDP on HTTP(S) origins
through the runtime's saved grants, including non-default ports, without a
per-request claim of user approval. Managed policy and saved denials still
apply. Restrict `full_cdp.allowed` with a destination override when broad
web-origin access is not intended. See the
[browser guide](../farstep/skylight/guides/browser.md) for the permission
boundary.

OpenCode quota v6 reads
[`opencode-quota/settings.jsonc`](../config/settings/opencode.nix) under the
OpenCode config directory, replacing `quota-toast.json`. The managed settings
export and Home Manager module use the new path. V6 no longer supports disabling
maintainer notices, which are bundled into its Plugin tab.

### Build Farstep components independently

The [package set](../tools/nix/packages/packages.nix) exposes compilation and
assembly separately:

| Output                       | Owns                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------- |
| `ai-javascript-dependencies` | Frozen external dependency installs, with separate development and production outputs |
| `ai-shared`                  | Compiled values, runtime, toolkit, and their runtime dependency links                 |
| `farstep-modules`            | Farstep TypeScript compilation and adjacent runtime resources                         |
| `farstep-javascript`         | Runtime assembly of Farstep modules, shared packages, and external dependencies       |
| `farstep-desktop`            | Native desktop executable, desktop runtime, and Rust protocol                         |
| `farstep-service`            | Privileged service executable without desktop implementations                         |
| `farstep-extensions`         | Linux desktop JavaScript extensions, excluding the KDE C++ bridge                     |
| `farstep-kde-bridge`         | Independently compiled KWin QML plugin                                                |
| `farstep`                    | Platform launchers, native executables, desktop assets, and optional Sky payload      |
| `ai-app-modules`             | Root tooling and app compilation, without recompiling shared packages or Farstep      |
| `ai-javascript`              | Aggregate distribution assembled from app, shared, and Farstep outputs                |

For example, `just nix build farstep-service --no-link` builds the service
without compiling desktop or JavaScript code. Build `farstep-javascript` to
exercise the runnable JavaScript tree, rather than the compile-only
`farstep-modules` output.

Source changes propagate through their owning component and its assemblers.
An OMP implementation edit does not rebuild Farstep. A service implementation
edit rebuilds the service and final Farstep assembly, not desktop code. An
extension or bridge edit rebuilds that component and final assembly, not the
JavaScript runtime. Core implementation edits rebuild core and runtime
assemblies, not Farstep or app module compilation.

Standalone Farstep installs its runtime dependencies from the same
[lockfile](../farstep/dependencies/bun.lock) as the Windows distribution.
The module compiler uses its own lockfile. Changes to the root workspace
lockfile or OMP patches no longer invalidate either input. The aggregate
`ai-javascript` distribution still uses the root lockfile. Run
`just nix deps` after updating a lockfile used by Nix.

The [native builder](../farstep/nix/native/native.nix) uses Crane to cache external
Rust dependencies, protocol, backend API, image processing, MCP runtime, and
host-platform implementation separately. CLI edits reuse every library cache.
Image and MCP edits preserve each other's caches. Linux systemd edits rebuild
systemd and the CLI, not the desktop backend. Platform sources for other hosts
do not enter the build. The [service](../farstep/nix/service.nix) has a separate
dependency cache without graphical libraries.

Rust builds still share workspace manifests, `Cargo.lock`, and release
settings. Changes to those inputs or actual shared dependencies can rebuild
their consumers. Final executable linking retains release-profile LTO.

The [module compiler](../tools/nix/javascript/modules.nix) selects Vite projects
with `AI_BUILD_PROJECTS`. The
[installer](../tools/scripts/vite/install.ts) supports `--modules-only` for
compilation outputs. Default workspace builds still include distribution
resources. Typechecking remains a separate workspace CI gate rather than a
dependency of every component build.

## Maintain integrations and pins

| Task                                        | Command or source                                                      |
| ------------------------------------------- | ---------------------------------------------------------------------- |
| Check or regenerate OMP patches             | `just omp patches check`, `just omp patches sync`                      |
| Update OMP's pinned release                 | `just omp update VERSION`                                              |
| Bundle Linux desktop extensions             | `just farstep extensions --out .generated/extensions`                  |
| Build native Rust code                      | `just rust build --release`, `just rust test`                          |
| Package Farstep                             | `just farstep package --help`                                          |
| Configure ChatGPT plugins and policy        | `ai chatgpt configure`                                                 |
| Check or regenerate pinned Sky declarations | `just sky check`, `just sky sync`                                      |
| Verify downloads or update Sky pins         | `just sky verify`, `just sky update`                                   |
| Select a macOS ChatGPT archive              | `just nix update chatgpt --version=MAJOR.MINOR.BUILD`                  |
| Refresh Bun hashes or PowerShell analyzer   | `just nix update bun` or `powershell-analyzer`                         |
| Regenerate Bun-to-Nix dependencies          | `just nix deps`                                                        |
| Refresh flake inputs                        | `nix flake update`                                                     |

Keep OMP patches small, independently applicable, and zero-fuzz. Prefer
extensions for tools and presentation. The
[profiles](../apps/omp/runtime/profiles.json) separate shared SDK hooks from
runtime-only host changes. Keep observer ownership, transcript framing,
clipboard integration, and keybinding-tip changes in their own patches.

Keep the Puppeteer overrides in the [root manifest](../package.json) and
[runtime closure](../apps/omp/runtime/upstream/package.json) aligned with the
[OMP development dependency](../apps/omp/package.json). The browser adapter
crosses those package boundaries, so separate versions produce incompatible
private browser types. Refresh both lockfiles and regenerate Nix dependencies
after changing the shared version.

The [compact extension](../apps/omp/extensions/compact/index.ts) installs footer
segments, billing and effort labels, tool previews, live HUD summaries, and
ribbon painting. It uses the host's semantic checklist and composer shape
hooks without changing the saved shape ID. Core patches retain transcript
framing, visual clipping, and session-owned observer hooks. Keep presentation
policy in the extension and reuse upstream presenters and width bounds where
they fit.

Transparent tool backgrounds belong in managed themes: set `toolPendingBg`,
`toolSuccessBg`, and `toolErrorBg` to empty strings. Other themes retain their
own backgrounds instead of inheriting a process-wide override.

The [browser adapter](../apps/omp/runtime/overlays/workspace/adapter.ts)
and [transfer policy](../apps/omp/runtime/overlays/compression/compression.ts)
load statically, before extension startup, so native browser, auth, file, and
blob paths share deployment policy. Browser ownership and file staging remain
in core. Network transfers require zstd on both endpoints, while same-machine
SSH uses an uncompressed stream. Compress the entire bounded read command,
including its fallback branches, without hiding producer failures.

The [MCP extension](../apps/omp/extensions/mcp/index.ts) registers once and
uses the current session's manager. Status is read-only and includes disabled
configurations without starting servers. Lifecycle actions await the native
handshake and catalog refresh. An accepted start, stop, or restart finishes
even if its caller cancels observation, so cancellation is not rollback.

OMP session output spills use `local://N.log`. Extensions allocate them without
a tool-name prefix, as in the
[sudo adapter](../apps/omp/extensions/remote/sudo/sudo.ts). Keep spill
allocation and output metadata on the same session.

`just omp patches check` verifies source hunks at their exact pinned
coordinates, applies both profiles, and checks generated npm patches. Regenerate
edited hunks against pristine source rather than retaining coordinates from
earlier releases. After an upgrade, check a fresh interactive launch and first
message. Inspect launcher stderr for fallback to an older cached runtime. See
[patch maintenance](../tools/scripts/omp/patches/patches.ts) and
[runtime launch](../tools/scripts/omp/runtime/launch.ts).

Use the shared [`extractArchive`](../tools/scripts/archive/archive.ts) for
maintenance payloads. It stages extraction before validating the single-root
layout and moving children into the destination. Pass `false` only for flat
payloads. ZIP extraction uses the installed archive library. Tar extraction
stays native because the library materializes file symlinks instead of
preserving them.

The runtime profile exposes `/goal` to RPC hosts through the
[goal patch](../apps/omp/runtime/patches/ui/rpc/goal.patch). For automatic goal
continuation, add `rpc` to `goal.continuationModes` in a host-specific
`--config` overlay. Keep `interactive` in the list to retain terminal
continuation, and avoid enabling it globally for unrelated RPC clients.

In super.engineering Chat UI, OMP shows `ask` forms as native prompts, one field
at a time. The [compatibility patch] does not change the named form values OMP
returns.

[compatibility patch]: ../apps/omp/runtime/patches/ui/super/dialog.patch

Build Farstep on its target platform. On nix-darwin, system activation selects
the Farstep job runner, ahead of any older per-user installation. Update it
through the system configuration rather than the standalone installer.
For standalone Unix installs, build `.#farstep` with Nix and run the output's
`bin/farstep install --package-path /nix/store/...`. Remote installs require
a trusted store output on the target. Windows packaging requires Bun, Rust,
.NET, and WiX. Read [packaging](../farstep/packaging/) before deployment.

`ai chatgpt configure` modifies plugins and app policy. Relaunch ChatGPT after
launcher environment changes. Sky archives and checksums live in
[pins.json](../farstep/runtime/sky/runtime/pins.json). Platforms release
independently, so a version string alone does not establish matching artifacts.

Install and update Ghidra, its extensions, and its MCP servers through
[ghidra-nix]. The `ai ghidra` commands and `programs.ai.ghidra` options have
been removed. Use `programs.ghidra` on Linux or macOS; on Windows, run the
Linux tools in WSL. For macOS shared-cache images, use `ipsw dyld extract`
and import the resulting Mach-O in Ghidra.

Use the `ghidra-*` AI client launchers from [ghidra-nix]. For OMP's
Ghidra-backed `read` and `dsm`, use `ghidra-omp` from a revision with native
runtime selection; older launchers only configure MCP. To use the MCP server
in ordinary clients, set `programs.ai.host.ghidraBridge` to
`programs.ghidra.ai.enabledServers.ghidra.command` from a configured Ghidra
profile. The `ai` module does not start a separate backend.

[ghidra-nix]: https://redirect.github.com/4evy/ghidra-nix

Review pin, hash, lockfile, and generated-file changes together. Renovate's
[artifact workflow](../tools/scripts/renovate/artifacts.ts) synchronizes derived
inputs. Read the [runner](../.github/scripts/renovate/renovate.ts) before
changing automation.

The scheduled Renovate workflow uses its built-in `GITHUB_TOKEN`, so PRs belong
to `github-actions[bot]`. It needs contents, pull requests, and issues write
permissions, and the repository's Actions policy must allow creating pull
requests. No personal token or separate GitHub App credentials are used.
The runner only runs in Actions and overrides inherited Renovate and GitHub
CLI tokens with the workflow token.

GitHub does not trigger normal PR workflows for changes made with
`GITHUB_TOKEN`, and that token cannot push workflow-file updates. Run the
relevant checks manually for bot PRs and update workflow pins outside Renovate.

## Commit changes by domain in OMP

Use `/commit` to have the current AI review `jj diff` and `jj st`, group the
working-copy changes by purpose, and create a separate `jj commit` for each
domain. Add scope with `/commit <instructions>`, such as
`/commit only the remote execution changes`.

The [file-based command](../apps/omp/commands/commit.md) keeps related code,
tests, documentation, and generated files together. It requires selective
commits when files span domains, stops rather than creating empty commits or
committing conflicts or suspected secrets, and reports commit IDs and remaining
changes. It does not push or move bookmarks.

This is a prompt workflow, not a plugin or a deterministic commit engine. The
AI uses the current session's tools and repository instructions. The shared
OMP settings module installs it at `~/.omp/agent/commands/commit.md`. For a
checkout-only setup, copy the command into the target repository's
`.omp/commands/commit.md`, then reload OMP.

The patched runtime exposes OMP's built-in selective Git commit workflow as
`/agent-commit` so it does not shadow `/commit`. The eval `commit` API is
unchanged.

## Rebase onto the updated remote base in OMP

Use `/rebase` to update the remote base and rebase the current local stack,
including working-copy changes, onto it. Add context with
`/rebase <instructions>`, such as `/rebase use the work remote`.

The [file-based command](../apps/omp/commands/rebase.md) uses `gh api` to
discover whether the selected GitHub remote is a fork and which `main` or
`master` branch it uses. For a fork, it first merges the latest corresponding
upstream branch into the fork's base branch on GitHub, preserving fork-only
commits. This also handles forks whose base branch has a different name from
upstream. It verifies the sync before running `jj git fetch`, then rebases onto
the freshly fetched remote bookmark.

Invoking `/rebase` authorizes that fork-base sync. It does not authorize
force-resetting the fork, pushing local work, or changing pull requests. GitHub
authentication and permission to update the fork are required. Ambiguous
branches, failed syncs, and destructive choices must be resolved before the
command fetches or rebases.

The AI resolves conflicts throughout the rebased stack, restores the original
working-copy change, and verifies that no affected revision remains conflicted.
This is a prompt workflow, like `/commit`, not an automatic merge algorithm.
If a conflict needs a decision the AI cannot safely infer, it asks rather than
discarding either side or claiming completion.

The shared OMP settings module installs it at
`~/.omp/agent/commands/rebase.md`. For a checkout-only setup, copy the command
into `.omp/commands/rebase.md` in the target repository, then reload OMP.

## Start a quick chat in OMP

Use `/quick` to start a new, empty chat with `openai-codex/gpt-6-luna`.
The [quick extension](../apps/omp/extensions/quick/index.ts) keeps the
previous conversation intact and selects Luna only for the new chat. It
does not update the configured default or last-used model. Closing and
reopening OMP restores the normal model, including when resuming this chat.
Starting another chat with `/new` also leaves the quick model behind.

The extension ships with the default OMP extensions and requires the pinned
patched runtime. For a checkout-only run, load it with
`omp -e ./apps/omp/extensions/quick/index.ts`.

## Improve a prompt before sending

In OMP's interactive editor, write a draft and press **Alt+I**. The
[prompt-improvement extension](../apps/omp/extensions/improve/index.ts) uses
**GPT-6 Luna at low effort with Standard service**, independently of the main
chat's model, effort, and `/fast` setting. Review or edit the result, then
press **Ctrl+Shift+Enter** to put it back in the composer. It is not sent
until you submit it normally.
Press **Escape** during generation or review to keep your original draft.
Provider errors also leave the original intact. The rewrite must preserve file
and model mentions, skill and attachment chips, links, and leading slash
commands. If the model changes those references, the original draft is kept.
Backticks around file mentions and newly adjacent prose punctuation after
links do not count as changed references. Shell input (`!` and `$` prefixes)
is not rewritten.

Like [Super's enhancement action][super-enhance], improvement aims to clarify
the deliverable and make success concrete, not just paraphrase. Its isolated,
tool-free request uses the current branch's recorded conversation context,
without adding chat messages or changing the main agent's settings. It does
not run a separate repository-research pass or invent facts about unread
files. If Luna is unavailable or the request fails, the original draft is
kept rather than silently falling back to an expensive model.

Switching sessions, branches, or tree positions cancels an open improvement.
The isolated request does not discover repository instruction files.

You can also use `/improve <prompt>`, or `/improve` to open a draft editor.
The extension ships with the default OMP extensions. For a checkout-only run,
load it with `omp -e ./apps/omp/extensions/improve/index.ts`.

Override only the rewrite route with `--improve-model PROVIDER/MODEL` (or a
configured model-role alias). Add `--improve-fast` only when you deliberately
want premium Fast service for rewriting. Neither option changes the main
chat. The generation indicator shows the rewrite model and service tier.

[super-enhance]: https://super.engineering/docs/terminal-and-chat/#enhance-a-prompt
