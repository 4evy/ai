# Develop and maintain the AI tools

Use this guide to [set up a checkout](#set-up-a-checkout),
[find the code to change](#choose-where-a-change-belongs), and
[check your work](#check-and-format-changes). Run commands from the repository
root unless noted. For an installed system, see
[installation](#install-and-activate) or [OMP workflows](#use-omp-workflows).

## Set up a checkout

Enter the [Nix development shell](../tools/nix/dev/dev.nix), then install
the versions pinned in [package.json](../package.json):

```sh
just dev
just install
```

Run one command in the shell with `just dev just check types`. Without Nix,
install the pinned Bun, Just, and the native dependencies your task needs,
then run `just install`. Prefer Linux for Linux builds and Nix work; use macOS
for Darwin builds.

`just install` uses frozen lockfiles and skips lifecycle scripts. Workspaces
share the root `bun.lock`. `tools/runtime/`, `farstep/dependencies/`,
`apps/omp/runtime/upstream/`, and the
[Nix module compiler](../tools/nix/javascript/compiler/bun.lock) have
separate lockfiles.

For native work, use `nix develop .#native`. On Darwin it includes the
[desktop toolchain](../farstep/nix/native/native.nix), linker settings, SwiftPM,
and SDK Swift overlays for the Rust bridge crates.

For experimental Rust work on Apple silicon or ARM64 Linux, try:

```sh
nix develop .#blaze -c blaze test -p farstep-protocol --workers 2
```

The [pinned Blaze release][blaze-release] has no x86-64 binary. Its shell
adds missing records to `~/.blaze/toolchain`. Blaze's compiler cannot
check the full macOS workspace (Swift bridge build scripts and `rmcp` macro
expansions). Use Cargo for definitive checks and Nix for releases.

[blaze-release]: https://redirect.github.com/indexable-inc/blaze/releases/tag/v0.20261222.2

### Find a command

| Command                                      | Purpose                               |
| -------------------------------------------- | ------------------------------------- |
| `just`                                       | List the recipe tree                  |
| `just help omp patches check`                | Show a recipe's implementation        |
| `just --dry-run nix build farstep --no-link` | Preview a command                     |
| `ai --help` or `ai GROUP --help`             | Discover installed utilities          |
| `bun tools/scripts/cli/cli.ts --help`        | Discover CLI routes from the checkout |

## Choose where a change belongs

Read the owning implementation before editing. Import shared packages through
their explicit exports: runtime can import values; toolkit can import both.
Apps and Farstep can import all three. Shared packages must not import apps
or Farstep.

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

Group related source files under a feature directory. Name the main file after
the directory: `foo/{foo,bar,boom}.ts`, not `foo-bar.ts` or `fooBar.ts`. Keep
filenames required by tools, published artifacts, or upstream code.

Within a workspace, use relative imports or workspace aliases. Across
workspaces, use package exports. Farstep protocol imports neither clients nor
implementations; clients and runtime can import transport, not each other. Check
[Farstep exports](../farstep/package.json) before adding an entry point.
Register subprocess entry points in
[projects.ts](../tools/scripts/vite/projects.ts). The
[Nix package](../farstep/nix/javascript.nix) compiles each component from its
own source roots. For example, a transport edit rebuilds transport and the
assembled package, not protocol or the machine runtime.

### Find the owner of a Farstep change

- **Workflows:** the [worker](../farstep/runtime/jobs/workflow/worker.ts)
  schedules work and owns child lifetimes. The
  [ledger](../farstep/runtime/jobs/workflow/ledger.ts) claims execution,
  serializes journal writes, recovers jobs, and finalizes results. Import
  record types and storage operations from their owners, not the service.
- **Desktop:** the [Rust workspace](../Cargo.toml) places desktop contracts in
  `api`, bounded PNG processing in `image`, MCP routing in `runtime`, backends
  in `platform`, and the executable in `cli`, under `farstep/native/desktop/`.
  Keep native MCP schemas, metadata, and encoding in
  [tools.rs](../farstep/native/desktop/runtime/src/server/tools.rs); keep
  ownership, consent, and input in
  [session.rs](../farstep/native/desktop/runtime/src/server/session.rs).
  Helper negotiation and workspace leases have sibling modules.
  `farstep/native/systemd/` owns systemd commands.
- **Wire changes:** update the Rust and TypeScript contracts together.
  Negotiate identity, protocol major, and capabilities before operations.
  Before launching user code, verify the versioned script API and the
  [runner generation](../farstep/runtime/jobs/script/runner.ts). A helper
  version or installation ID alone does not identify the active runner.

### Preserve execution and recovery guarantees

- **Launch:** helper startup errors fail the connection before protocol
  traffic. Closing request input must let the helper flush its final response.
  On PTY setup failure, the broker records the failed job, then releases the
  startup wait with the original error.
- **Exit status:** await every zx command. Preserve an explicit
  `process.exitCode`. Uncaught errors fail the script; uncaught zx child
  failures retain the child's exit status.
- **Reconnect:** the broker owns processes and output. Gateways restore job
  routes and completion subscriptions, not the conversation or model loop.
  Persistent jobs can outlive a connection or RPC wait, not necessarily a
  supervisor crash or reboot. A lease is not proof of process liveness.
  Inspect the existing handle or receipt; never replay commands or input.
- **Inspect:** workflow inspection reads records without creating locks or
  starting a broker. `observation` distinguishes durable journal state from
  broker or start-fence evidence. Even exit 0 on the native root doesn't
  prove completion. Launch contention waits only within the pre-start budget.
  Only failures before the start fence establish that work never started.
  Acknowledge delivery with the stable completion ID.
- **Desktop:** offer `open` only when the helper advertises it. The native
  backend enforces prerequisites and preserves error codes and text-input
  receipts. An isolated workspace is neither a sandbox nor a guarantee of
  background input. Frame IDs reject stale captures; they don't make input
  atomic with observation or prove the app acted on it.

## Inspect Farstep without starting work

Run these read-only commands in a checkout, or use `farstep doctor` and
`farstep work list` with an installed helper:

```sh
bun farstep/runtime/main.ts doctor --command bun
bun farstep/runtime/main.ts work list --project "$PWD" --limit 20
```

- **Inspect a helper:** `doctor` doesn't start a broker, load a shell,
  request desktop access, or capture a screen. Use `--scope SCOPE_ID` to
  inspect a recorded endpoint.
- **List work:** the default shows actionable records. Omit `--project` to
  include all projects. Add `--history` (agent snapshot: `history: true`)
  for completed work, terminal jobs, stale sessions, expired claims, and
  acknowledged handoffs. Follow `pagination.nextCursor` while
  `pagination.hasMore` is true. Collections share the page offset; records
  can change between pages.
- **Interpret state:** only the initial actionable agent snapshot refreshes
  native observations, for at most the 100 oldest nonterminal records.
  Continuations and history read stored state. Live claims or jobs can keep a
  disconnected owner visible. Neither age nor presence proves current process
  state. Matching durable completion events show pending delivery; an empty
  queue can also mean unsubscribe, not acknowledgement. Claims and handoffs
  don't confer job control. See
  [coordination views](../farstep/runtime/coordination/views.ts).

## Use Farstep from a shell-based harness

Use the JSON CLI to run Farstep without OMP. Install Bun, Bash, and a
compatible activated helper first. For SSH, configure OpenSSH batch
authentication. The CLI doesn't install or activate the helper.

```sh
bun run farstep:tools --help
bun run farstep:tools --discover
bun run farstep:tools --state /tmp/farstep-work < request.json
```

`--discover` prints the validated action schema and discoverable tool
metadata. Installed workspace packages expose the same CLI as `farstep-tools`.
Keep the private `--state` directory: it pins the installation, scope, owner,
launch specification, and native job ID. The CLI records intent before
launch. Names are single-use: if a reply is lost, observe the same name.

To run a service remotely and inspect its result locally:

1. Send `connect` with an OpenSSH `target` and absolute `cwd`.
2. Send `launch` with a `name`, either a Bash `command` or TypeScript `script`,
   and `ready: {"port": 38475, "host": "127.0.0.1"}`. The service must bind its
   own loopback listener. The job persists after the CLI disconnects.
3. Send `observe` with the same `name` from a fresh invocation. Use `reconnect`
   to verify the saved helper identity without starting work.
4. Run `forward` in a separate local process with that `name` and
   `localPort: 38476`. Inspect `http://127.0.0.1:38476` on the Mac.
5. Once the application finishes writing, send `retrieve` with the job `name`,
   absolute remote `source`, local `destination`, and `expectedSha256: null`
   for a new file, or the current destination hash for replacement. Transfers
   verify both ends, not application completion. Limit: regular files ≤16 MiB.
6. Send `stop` with the same `name` and verify that the forward exits.
   Stopping just the forward closes the listener, not the service. Forwarding
   binds only `127.0.0.1`; job exit or inspection failure closes the listener
   and SSH channels.

The shell CLI uses `farstep jobs` without a shared registry: its jobs don't
appear in `farstep work list`. OMP passes `--coordination` to publish its
session and job metadata for claims and handoffs. Both modes use the same
broker and verify job identity on reconnect. Upgrade client and helper
together when leaving a release that required coordination for every launch.

## Store job output and recovery records

Each job queues at most 1 MiB and 256 chunks for persistence. Pipe readers
wait for storage; PTY callbacks can't. Overflow or storage failure fails
the job and stops its producer instead of dropping output. Publish completion
only after output settles and metadata is durable. Diagnostics record queue
peaks, rejected and retained bytes, and failures.

Output rotates through two generations of up to 25 MiB each. Job metadata,
single-use names, pending completions, and action receipts don't expire.
Storage for these records can grow; rotation must not lose unresolved outcomes
or shorten deduplication.

Store durable records in the execution scope's `broker/jobs` directory;
keep sockets, PID files, and tokens in the short runtime directory. Migrate
old records through synced staging before removing the originals. Explicit
shutdown waits for owned jobs and output persistence. If the supervisor is
killed, report unknown outcomes; don't adopt processes or replay work.

## Read job results in OMP

The job card separates status, exit code, duration, and step results from
output. Foreground observation refreshes the card without consuming final
output. Background completion shows the outcome, job name, exit code, and
elapsed time when available.

- **Terminal:** expand the result (**Ctrl+O** by default) for retained files,
  logs, and metadata. Native terminals have a separate **Args** view for
  Farstep management and Skylight calls. Both terminal types use the same
  [presenters](../apps/omp/extensions/remote/jobs/render.ts). Parse errors,
  truncation, readiness failures, and unknown state remain visible when
  collapsed.
- **super.engineering Chat UI:** inspect the named job with `job`. Chat
  notices omit logs and recovery details; the agent receives the structured
  completion, including its stable ID.
- **Model output:** the
  [first JSON line](../apps/omp/extensions/remote/jobs/output.ts) contains
  identity, lifecycle, observation, readiness, and cursors. Workflow and step
  lines follow. Successful non-PTY runs include stdout, stderr, and file
  metadata. JSON/JSONL results show parsed values without repeating stdout;
  parse errors retain a raw preview. Large previews flag omissions; the card
  keeps full workflow details.

Check preview, persistence, and parsing separately. A clipped preview may have
a complete artifact; exit 0 doesn't prove parsing succeeded. Use the recovery
job, step, cursor, and artifact to read omitted bytes. Explicit cursor reads
advance through output. Don't rerun the producer. An observation timeout
doesn't prove command failure: distinguish readiness expiry, a failed probe,
incomplete output, and unknown process state. Processed input receipts prove
broker acceptance, not application acknowledgement.

## Parse TypeScript CLI arguments

Use [Optique parsers](../farstep/runtime/cli/cli.ts) for options, positionals,
and subcommands: `parseSync` or `runParserSync`, and `formatMessage` for
errors. Use defaulted greedy `passThrough` to forward flags and literal `--`
tokens intact. If a third-party launcher doesn't interpret arguments, pass
them through unchanged.
Validate arguments before starting work or changing machine state.

## Compose Effect at runtime boundaries

Use the installed version's `node_modules/effect/src/` and
`node_modules/effect/ai-docs/` as references. Leave pure transforms, schemas,
and host callbacks in their native form.

- **Promise boundaries:** compose operations first, then use shared
  [`run`, `attempt`, or `Lifetime`](../packages/runtime/effect/effect.ts) to
  preserve native errors, cancellation, and tracing. Keep spans sanitized
  with `operationEffect`. Use `awaitOnInterrupt` if a native operation must
  settle before releasing resources or reporting cancellation.
- **Ownership:** use `Lifetime.acquire` or `acquireEffect` when startup
  transfers scoped resources to a longer-lived owner. Failure or cancellation
  closes the lifetime. Use `run` or `runEffect` for operations that must
  leave the owner intact on failure.
- **Resources:** use `Effect.acquireRelease` or `Effect.acquireDisposable`
  in a scope and scoped fibers for background work. Reuse stream operators
  and shared [process](../packages/runtime/effect/process/process.ts) and
  [file](../packages/runtime/effect/fs/fs.ts) resources. Set concurrency in
  `Effect.all` or `Effect.forEach`. Don't retry commands, writes, or input
  that may already have taken effect.
- **Native callbacks:** bridge one response with `Effect.callback`. Complete
  a shared `Deferred` from a synchronous callback with `Deferred.doneUnsafe`,
  not another runner. Keep owned work in fibers until a caller needs a Promise.
- **TypeScript:** prefer inferred predicates when filtering optional values.
  Use `using` or `await using` for disposable resources. Retain explicit cleanup
  when order matters for publication, rollback, or termination.
- **Durable writes:** bind directory-flush depth once per record domain with
  [`durableJsonWriter`](../farstep/runtime/state.ts). It publishes privately
  and atomically, then flushes directory entries nearest-first. Immutable
  workflow reservations still publish through exclusive hard links.
- **MCP:** acquire clients with
  [`McpSession.acquireEffect`](../packages/toolkit/mcp/session/session.ts).
  The caller negotiates the protocol; the scope owns startup, rollback,
  and the session lifetime.
- **Tool definitions:** use
  [`compileSchemaTool` or `compileEffectTool`](../packages/toolkit/tool/tool.ts).
  Register compiled tools in adapters; don't project and parse schemas again.
  Name the handler result type if its progress callback makes inference
  circular. Map unsupported content explicitly; toolkit carries the result type
  through progress and completion.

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

`just check` runs root checks except PowerShell and Nix. See
[package.json](../package.json) and
[check.just](../tools/just/check/check.just). For one workspace, run
`bun run build` or `bun run typecheck` in its directory.

Format with `just fmt` (`nix fmt`), or target one file:

```sh
just fmt all --no-cache docs/guide.md
```

Use rumdl's 80-column prose reflow and aligned tables, then run `rumdl check`.
Treefmt's `--fail-on-change` writes changes before reporting them; the
flake's `treefmt` check uses a temporary copy.

Edit maintained sources, then regenerate outputs with their owning command.
Don't track build output, credentials, sessions, databases, or personal
records. Keep implementation notes in nearby comments or docstrings.

### Edit text consumed by tools

Write stable instructions in Markdown. Render changing facts with `{{name}}`
placeholders from the owning schema or constants. Load guides with
[`readGuide`](../packages/toolkit/guide/guide.ts), and use `guideExample` to
validate examples before rendering. Load named text sections with
[`readText`](../packages/toolkit/text/text.ts). **Keep their headings intact:**
callers use them as lookup keys. In unrendered guides like this one, link to
source rather than copying limits or action lists.

## Install and activate

For prebuilt packages, choose a tag from [Releases][releases]. The
`YYYY-MM-DD-abcd` tag uses the commit's UTC date and first four SHA digits.
Releases cover `x86_64-linux`, `aarch64-linux`, and `aarch64-darwin`.

```sh
tag=YYYY-MM-DD-abcd # Replace with the chosen release tag
release="https://github.com/4evy/ai/releases/download/$tag"
nix profile add "tarball+$release/ai-prebuilt.tar.gz#ai-tools" --accept-flake-config
```

Use `#farstep` for Farstep without the proprietary Sky runtime. The prebuilt
flake does not include ChatGPT; the module can still use a separately
installed app or build the ChatGPT package locally.

For declarative installs, point the `ai` flake input at the same dated
`tarball+https://…/ai-prebuilt.tar.gz` URL and import the modules listed below.
They select the release's packages without a `nixpkgs` override. The
nix-darwin and NixOS modules also retain the signed cache in the system
configuration. On a multi-user install, [configure the Nix daemon][nix-cache]
before the first build with the `url` and `keys` from the release's `cache.json`
asset as `extra-substituters` and `extra-trusted-public-keys`, respectively.
Repeat for a new tag before upgrading; each release has its own signing keys.

[releases]: https://redirect.github.com/4evy/ai/releases

To install the launcher bundle from a checkout instead:

Run `nix profile add .#ai-tools`. To build without installing, use
`just nix build OUTPUT --no-link`.

After installing either way, run `ai setup` to install upstream CLIs with Bun
and prepare OMP's patched runtime in the user cache. Use `ai update` for all
tools or `ai update TOOL` for one; preview package changes with `--dry-run`. See
[setup.ts](../tools/scripts/setup/setup.ts).

Nix builds use the official NixOS cache. The flake also offers the
[Nix Community cache](https://nix-community.org/cache/) for dependencies not
in the official cache. On a multi-user install, [configure the Nix
daemon][nix-cache] if it does not already allow the cache. The [GitHub Actions
cache](../.github/workflows/nix.yml) is separate and only shares builds
between CI jobs.

[nix-cache]: https://nix.dev/guides/recipes/add-binary-cache.html

For declarative settings, import `ai.homeManagerModules.default`,
`ai.nixosModules.default`, or `ai.darwinModules.default`. Set
`programs.ai.enable`, then override tools as needed. Enable ChatGPT and Farstep
desktop separately. On nix-darwin, set `programs.ai.user.enable` and declare the
primary user's home. See [options](../tools/nix/common/common.nix) and the
[Darwin adapter](../tools/nix/darwin/darwin.nix).

On Linux, Farstep desktop starts only with Sway. Use a Sway session that
starts `sway-session.target` and imports `SWAYSOCK` and `WAYLAND_DISPLAY` into
the systemd user manager. If the previous installer recorded files for
retired desktop adapters, uninstall with that release before installing the
Sway-only package. Farstep jobs and file tools don't require Sway.

Override `programs.ai.package` to replace the launcher and its data without
replacing the Farstep or ChatGPT packages. Activation preserves undeclared
writable settings. `just config generate` and `just config export` stage
settings for inspection; neither activates them.

The [browser policy](../config/settings/settings.nix) exports
`.codex/browser/config.toml`. Its saved grants allow raw CDP on HTTP(S) origins,
including non-default ports, without per-request approval claims. Managed policy
and saved denials still apply. For narrower grants, override `full_cdp.allowed`
at the destination. See the
[browser guide](../farstep/skylight/guides/browser.md).

OpenCode quota v6 uses
[`opencode-quota/settings.jsonc`](../config/settings/opencode.nix) in the
OpenCode config directory, not `quota-toast.json`. The export and Home Manager
use the new path. Maintainer notices in the Plugin tab can't be disabled.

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
| `farstep-extensions`         | Sway workspace broker and rules                                                       |
| `farstep`                    | Platform launchers, native executables, desktop assets, and optional Sky payload      |
| `ai-app-modules`             | Root tooling and app compilation, without recompiling shared packages or Farstep      |
| `ai-javascript`              | Aggregate distribution assembled from app, shared, and Farstep outputs                |

Other installable outputs include `ai-tools`, `ai-configs`, `farstep-sky`,
and `chatgpt`. The Sway workspace broker is Linux-only.

- **Pick the narrowest build.** `just nix build farstep-service --no-link`
  needs neither desktop nor JavaScript. Use `farstep-javascript` to exercise
  runnable JavaScript; `farstep-modules` compiles only. Source edits rebuild
  their owner and its assemblers. An OMP edit doesn't rebuild Farstep; service
  and extension edits don't rebuild each other. Shared implementation edits
  rebuild core/runtime assemblies, not Farstep or app module compilation.
- **Update dependencies.** Standalone Farstep and the Windows distribution
  share a [lockfile](../farstep/dependencies/bun.lock). The compiler has its
  own; neither depends on the root lockfile or OMP patches. `ai-javascript`
  still uses the root lockfile. Run `just nix deps` after changing a Nix input
  lockfile.
- **Native caches.** The [Crane builder](../farstep/nix/native/native.nix)
  caches external Rust dependencies, protocol, backend API, image processing,
  MCP runtime, and the host platform separately. CLI edits reuse all library
  caches; image and MCP edits preserve each other's. Linux systemd edits rebuild
  systemd and CLI, not desktop. Other platforms' sources stay out. The
  [service cache](../farstep/nix/service.nix) excludes graphical libraries.
  Manifests, `Cargo.lock`, release settings, and shared dependencies still
  affect consumers. Final linking uses release-profile LTO.
- **JavaScript compilation.** The
  [compiler](../tools/nix/javascript/modules.nix) selects Vite projects with
  `AI_BUILD_PROJECTS`. The [installer](../tools/scripts/vite/install.ts) accepts
  `--modules-only`; default workspace builds include distribution resources.
  Typechecking is a separate workspace CI check.

## Maintain integrations and pins

| Task                                        | Command or source                                     |
| ------------------------------------------- | ----------------------------------------------------- |
| Check or regenerate OMP patches             | `just omp patches check`, `just omp patches sync`     |
| Update OMP's pinned release                 | `just omp update VERSION`                             |
| Bundle the Sway workspace broker            | `just farstep extensions --out .generated/extensions` |
| Build native Rust code                      | `just rust build --release`, `just rust test`         |
| Package Farstep                             | `just farstep package --help`                         |
| Configure ChatGPT plugins and policy        | `ai chatgpt configure`                                |
| Check or regenerate pinned Sky declarations | `just sky check`, `just sky sync`                     |
| Verify downloads or update Sky pins         | `just sky verify`, `just sky update`                  |
| Select a macOS ChatGPT archive              | `just nix update chatgpt --version=MAJOR.MINOR.BUILD` |
| Refresh Bun hashes or PowerShell analyzer   | `just nix update bun` or `powershell-analyzer`        |
| Regenerate Bun-to-Nix dependencies          | `just nix deps`                                       |
| Refresh flake inputs                        | `nix flake update`                                    |

### Update OMP patches

1. Prefer an extension when the host exposes the inputs. Keep patches small,
   independently applicable, and zero-fuzz. The
   [profiles](../apps/omp/runtime/profiles.json) separate shared SDK hooks from
   runtime-only changes. Use overlays for helpers called by native code;
   patch only call sites and host state. Use `/hotkeys` for configured keys.
2. Regenerate edited hunks against pristine pinned source. Refresh the
   Puppeteer overrides in the [root](../package.json) and
   [runtime closure](../apps/omp/runtime/upstream/package.json) together with
   the [OMP development dependency](../apps/omp/package.json). Different
   versions have incompatible private browser types. Refresh both lockfiles
   and regenerate Nix dependencies.
3. Run `just omp patches check` to check hunk coordinates, apply both profiles,
   and check generated npm patches. After an upgrade, launch a fresh interactive
   session and send its first message. Inspect stderr for fallback to an older
   cache. See [patch maintenance](../tools/scripts/omp/patches/patches.ts) and
   [runtime launch](../tools/scripts/omp/runtime/launch.ts).

### Find an OMP integration

- **Display:** the [compact extension](../apps/omp/extensions/compact/index.ts)
  owns footer segments, billing and effort labels, previews, HUD summaries,
  and ribbon painting. Use the host's checklist and composer shape hooks
  without changing the saved shape ID. Reuse upstream presenters and widths.
  Core retains transcript framing, clipping, and session-owned observers.
  For transparent tool backgrounds, set `toolPendingBg`, `toolSuccessBg`, and
  `toolErrorBg` to empty strings in managed themes, not globally.
- **Browser and transfers:** the
  [browser policy](../apps/omp/runtime/overlays/workspace/workspace.ts)
  and [transfer policy](../apps/omp/runtime/overlays/compression/compression.ts)
  load before extensions so browser, auth, file, and blob paths share policy.
  Core owns browsers and file staging. Network transfers need zstd at both ends;
  same-machine SSH streams uncompressed. Compress the entire bounded read,
  including fallbacks, and propagate producer failures.
- **MCP:** the [extension](../apps/omp/extensions/mcp/index.ts) registers once
  and uses the current session manager. Status includes disabled servers
  without starting them. Lifecycle actions wait for handshake and catalog
  refresh. Canceling observation doesn't undo an accepted start, stop, or
  restart.
- **Output spills:** allocate `local://N.log` without a tool-name prefix.
  Keep allocation and metadata on the same session, as in the
  [sudo adapter](../apps/omp/extensions/remote/sudo/sudo.ts).
- **Archives:** [`extractArchive`](../tools/scripts/archive/archive.ts) stages
  extraction and checks for a single root before moving children. Pass
  `false` only for a flat payload. Use the archive library for ZIP, native
  extraction for tar so file symlinks remain symlinks.
- **Goals:** use `/goal` in the terminal. RPC clients use OMP's structured
  `goal` command. For automatic continuation, add `rpc` to
  `goal.continuationModes` in the host's `--config` overlay, not globally.
- **Forms:** super.engineering Chat UI displays `ask` fields one at a time as
  native prompts. The
  [compatibility patch](../apps/omp/runtime/patches/ui/rpc/display.patch)
  preserves OMP's named return values.

### Deploy Farstep, ChatGPT, or Ghidra

- **Farstep:** build on the target platform. On nix-darwin, system activation
  selects the runner ahead of older user installs; update through system
  configuration. For standalone Unix, build `.#farstep` with Nix and run the
  output's `bin/farstep install --package-path /nix/store/...`. A remote
  install needs a trusted store output on the target. Windows packaging needs
  Bun, Rust, .NET, and WiX. Read [packaging](../farstep/packaging/) before
  deployment.
- **ChatGPT:** `ai chatgpt configure` changes plugins and policy. Relaunch
  after launcher environment changes. Check Sky archives and checksums in
  [pins.json](../farstep/runtime/sky/runtime/pins.json): platform releases
  are independent, so matching version strings don't prove matching artifacts.
- **Ghidra:** the AI package includes the [ghidra-nix] suite on Linux and
  macOS; use WSL on Windows. `programs.ai.enable` installs it and wires its
  on-demand MCP bridge into the clients. No separate flake input, service,
  or host command is needed. The packaged `omp` uses the suite's Ghidra,
  JDK, and Python for native `read` analysis views and `dsm`. MCP projects
  remain separate from native OMP databases. Use `ghidra-omp` for the
  upstream launcher's additional MCP servers and instructions. For macOS
  shared caches, import the Mach-O from `ipsw dyld extract`.

[ghidra-nix]: https://redirect.github.com/4evy/ghidra-nix

### Review automated dependency updates

Review pins, hashes, lockfiles, and generated files together. The
[artifact workflow](../tools/scripts/renovate/artifacts.ts) syncs derived
inputs. Read the [Renovate runner](../.github/scripts/renovate/renovate.ts)
before changing automation.

Scheduled Renovate runs only in Actions, using `GITHUB_TOKEN` as
`github-actions[bot]`. It needs no personal token or PR write permission.
Renovate uses temporary `renovate-checked/` branches, not pull requests. The
runner dispatches
[dependency checks](../.github/workflows/dependency-checks.yml) on each new
revision because bot-token pushes do not trigger push workflows. On a later run,
Renovate fast-forwards `master` to a passing revision. Failed checks or artifact
regeneration leave the update off `master`; inspect the branch run and the
Dependency Dashboard. Update workflow pins separately.

## Use OMP workflows

`/commit` and `/rebase` are file-based prompts, not deterministic Git
commands. They use the session's tools and repository instructions. Shared
settings install them under `~/.omp/agent/commands/`. For a checkout-only
setup, copy the corresponding command into `.omp/commands/` and reload OMP.

### Commit by purpose

Run `/commit` or narrow its scope, for example
`/commit only the remote execution changes`. The
[command](../apps/omp/commands/commit.md) inspects `jj diff` and `jj st`, groups
related changes across files, and selects hunks in mixed files. It reports
commit IDs and remaining work. Unresolved conflicts or suspected secrets stop
the operation. It won't push, move bookmarks, or create empty commits. For the
built-in selective Git workflow use `/agent-commit`; the eval `commit` API is
unchanged.

### Rebase local work

Run `/rebase` or select a remote with `/rebase use the work remote`. The
[command](../apps/omp/commands/rebase.md) uses `gh api` to find the remote
base. For a fork, it first merges the upstream base on GitHub and verifies
the sync, preserving fork-only commits even if the branch names differ.
You need GitHub authentication and fork update permission. Invoking the
command authorizes that sync, not a force reset, push of local work, or PR edit.

After `jj git fetch`, the command rebases the local stack, including
working-copy changes, onto the fresh remote bookmark. It checks all affected
revisions for conflicts and restores the original working-copy change. When
branch selection, sync, or conflict resolution needs a decision, it asks.

### Start a quick chat

Use `/quick` to start an empty chat with `openai-codex/gpt-6-luna`. The
[quick extension](../apps/omp/extensions/quick/index.ts) preserves the
previous conversation and leaves the default and last-used models unchanged.
`/new` or reopening OMP restores the normal model, even on resuming the quick
chat. The extension ships by default and needs the pinned patched runtime.
To use a checkout, run `omp -e ./apps/omp/extensions/quick/index.ts`.

### Delegate desktop work

In OMP's terminal, use `/sky <task>` to run a local desktop task in a separate
session. Give the app, permitted actions, and what to verify.
For example: `/sky Check whether Calculator is running. Don't launch it.`
Escape cancels the worker, not input the app already received.

In chat, `skylight_task` takes a self-contained assignment and optional OpenSSH
`target` and `cwd`. The caller waits for a text report. Screenshots, tool calls
and REPL bindings stay in the worker, even when it uses the chat model. Both
sessions share the live desktop. Don't drive it concurrently. Raw tools are
opt-in: include `skylight,skylight_guide` in `--tools` only if you want direct
access in chat.

The [worker](../apps/omp/extensions/skylight/routing.ts) tries GPT-6.2 Sol
then GPT-6 Luna through OMP's Codex sign-in. To replace that list, pass
comma-separated `PROVIDER/MODEL` or `@role` entries in preference order:

```sh
omp --skylight-model openai-codex/gpt-6.2-sol,zai/glm-5.4,@smol
```

The active chat model always comes last, even if listed first. Only include
providers you trust with app contents and screenshots. Other providers may
bill separately. Models need vision and tools. Sol uses low effort and Fast
service by default; other models default to Standard. Set `--skylight-speed`
to `standard` or `fast` to override. Unsupported Fast falls back to Standard.

Unavailable providers get another chance on the first task after five minutes
or a longer provider cooldown. No background model calls. Once JavaScript
starts, the worker won't replay the task on another model: inspect the app
before resuming.

### Improve a draft before sending

1. Write a draft in OMP's interactive editor and press **Alt+I**, or use
   `/improve <prompt>`. `/improve` without an argument opens a draft editor.
2. Review and edit the suggestion. Press **Ctrl+Shift+Enter** to put it back
   in the composer, then submit normally. **Escape** during generation or
   review keeps the original. Switching sessions, branches, or tree positions
   cancels improvement.

Like [Super's enhancement action][super-enhance], the
[extension](../apps/omp/extensions/improve/index.ts) clarifies the deliverable
and success criteria. It uses the branch's recorded conversation in a
tool-free request. It doesn't add chat messages, inspect unread files,
discover instruction files, or change chat settings.

The rewrite must preserve file and model mentions, skill and attachment
chips, links, and leading slash commands. Backticks around file mentions
and new punctuation adjacent to links don't count as changed references.
If references change, the provider fails, or Luna is unavailable, the
original stays intact. There's no fallback model. Shell input starting with
`!` or `$` is never rewritten.

The default is GPT-6 Luna, low effort, Standard service, independent of the
chat's model, effort, and `/fast`. Override only the rewrite route with
`--improve-model PROVIDER/MODEL` or a model-role alias. Use `--improve-fast`
for premium Fast service. The indicator shows the rewrite model and tier.
The extension ships by default; load a checkout with
`omp -e ./apps/omp/extensions/improve/index.ts`.

[super-enhance]: https://super.engineering/docs/terminal-and-chat/#enhance-a-prompt
