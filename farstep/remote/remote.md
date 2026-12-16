# remote

## guide

Choose a guide: commands, SSH, coordination, scratch workspaces, environments,
jobs, files, privileged commands, or desktop access. Guides open no connection.

## coordination

Coordinate work through the target user's persistent Farstep registry. Omit
target locally or specify a saved SSH target ID. The canonical target workspace
defines project scope.

Read snapshot for actionable sessions, unfinished work, live claims, and
nonterminal job metadata. Set history:true for stored history, including
expired claims and terminal jobs; set allProjects:true across projects.
Only actionable snapshot cursor:0 observes jobs: up to 100 nonterminal jobs,
not necessarily all returned jobs.

Read inbox, thread, or events without consuming messages or observing jobs.
Follow pagination.nextCursor while pagination.hasMore. Keep history,
allProjects, and limit fixed. Snapshot cursors share offsets across changing
filtered collections; other cursors identify the last returned record.

Use session to state your purpose and work to create or update work. Claim
work and exact resource names atomically with an explicit renewable TTL.
Use link to associate your job with claimed work; use release to drop claims.
Claims do not transfer job control.

Use note to share text and acknowledge to mark addressed notes. Handoff offers
claimed work to another session, sends a note, and releases your claims. The
recipient must claim the work. Commands, environment values, logs, and job
controls stay private.

Save requestId and payload before mutating to recover a lost response.
Farstep generates omitted UUIDs and never replays writes automatically.

## run

Run a shell `command` or TypeScript `script` locally or on a saved SSH target.
Both support explicit environments, readiness checks, deadlines, interactive
job handles, and completion notifications.

## batch

Run dependent steps locally or over SSH. Supply one shell `command` or
TypeScript `script` per step. Supports concurrency limits, readiness checks,
guards, per-step results, and output artifacts. Batches persist by default.
Failure policies never retry steps.

## job

Inspect local or SSH jobs, await output, answer prompts, recover input receipts,
send keys, resize terminals, interrupt or stop jobs, or change their lifetime.

## desktop

Inspect Linux, macOS, or Windows desktop capabilities. Authorize or release
control, or open or release a supported isolated workspace. Only inspect has
read approval.

## screenshot

Capture a user-selected remote monitor or window with frame metadata for
pointer actions. Capture never authorizes input.

## input

Send input only to explicitly authorized desktop sessions. Pointer actions
require the latest frame. Text receipts report clipboard effects and partial
submission.

## helper

Inspect, plan, install, upgrade, or remove the helper over SSH on Linux or
macOS. Nix must already exist. Build or copy a trusted Farstep output into
the target store before activation.

## scratch

Create, list, inspect, or remove private temporary workspaces locally or on a
saved SSH target. Use the returned workspace ID, cwd, target, and file paths.
Workspaces survive sessions until removal or OS cleanup. Removal never stops
jobs.

## system

Inspect unattended access or run a bounded root Bash command on Linux or macOS.
Omit target locally or specify a saved SSH target ID. Grant access once with
farstep system enable on that machine. Commands have full system authority;
Farstep never retries them automatically.

## read

Read remote files up to {{LIMIT_MIB}} MiB or list directories with saved SSH
credentials. No target Farstep installation required. Reads return a full-file
SHA-256 for edits.

## write

Create or overwrite a remote file through SSH staging. Create missing parents,
preserve existing regular-file permissions, and replace symlinks to files.

## edit

Edit remote text and return a diff. Ambiguous matches require replace_all.
Recheck content before transfer; supply expectedHash to compare with an earlier
read. Editing a symlink to a file replaces the link.

## delete

Delete one remote file or symlink over saved SSH. Keep the symlink target.
Directories and missing paths return errors.
