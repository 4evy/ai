# Observe and control a job

Pass the exact launch handle to {{jobTool}}. Supported actions: {{jobActions}}.

- `status` reports state. Workflow inspection takes no locks and writes nothing.
- `logs` reads output; `screen` shows an active terminal frame.
- `wait` observes completion or a regex match. `waitSeconds`
  (0–{{jobWaitMaximum}} seconds) limits observation, not execution. Completion
  notifications arrive at agent step boundaries.

For one batch step, pass `step:"ID"` to `status`, `logs` or `cancel`, as in
{{stepStatus}}.

## Read or replay logs

Omit `cursor` for unread output. Logs, waits, input replies and notifications
share this cursor. To replay retained output from the beginning:

1. Start with `cursor:0`, as in {{jobLogs}}. `lines` (1–{{jobLineMaximum}})
   limits display, not retention.
2. Follow `output.recovery.logs` or `output.nextCursor` until no continuation
   remains. Replay returns successive prefix pages, not tail previews. Each
   cursor advances past displayed bytes on UTF-8 boundaries. Replay neither
   rewinds the unread cursor nor marks undisplayed bytes delivered.
3. Distinguish `output.responseTruncated` (incomplete preview) from
   `output.retentionGap` (broker log bytes before `availableStart` are gone).
   Use the exact returned recovery cursor; later cursors cannot restore lost
   bytes. Use `output.recovery.inspect` for the same handle. Workflow
   stdout/stderr artifacts have independent retention: use their returned
   reads instead of rerunning the command.

`job.executionOutcome` describes execution only. `observation.source`
distinguishes journal reads from in-memory reconciliation;
`observation.durableState` gives the recorded state. Check each step's
`output` for preview, persistence and parsing. Exit 0 proves neither durable
workflow success nor complete, valid output.

## Stop work

Use `interrupt` for SIGINT, `stop` to escalate termination, or `force` for
SIGKILL. `cancel` stops a workflow; with `step`, it cancels one step and blocks
dependants. Check descendant cleanup; leader exit or unknown cleanup proves
nothing about remaining processes.

Set `mode` to choose `lifetime:"session"` or `"persist"`. Persistence covers
client loss; inspect state after broker or host restarts. Session or branch
changes can affect control permissions. Recover locally without SSH or remotely
with the saved connection.

## Recover a launch

1. After an interrupted start or transport loss, inspect {{jobStatus}} with
   the saved handle or recover the original `requestId`. Only
   `outcome:"definitely-not-started"` proves the request never crossed the
   start fence. For `outcome:"unknown"`, recover the same reservation. Never
   substitute a new handle or ID.
2. Wait on a running handle. Disconnecting, canceling the tool call, or
   reaching an observation timeout does not stop work. The execution deadline
   and lifetime still apply.
3. If another launch or installation keeps the helper busy, inspect its
   returned handle. Once it finishes, retry the identical request serially.
   Use {{batchTool}} for concurrent steps.

## Recover input

Save `actionId` and arguments before sending input. If delivery is uncertain,
query {{inputReceipt}} with the saved handle and ID. Reusing that ID retrieves
the original receipt, even for changed input; launch recovery instead rejects
changed arguments. Check the outcome before assigning a new ID to new input.

`processed` confirms broker acceptance, not app acknowledgement. Inspect the
current screen or final output. After PTY exit, `screen` may show only
completion and new output. Use `logs` with `cursor:0` for retained output or
an input receipt for a historical frame. Neither that frame nor an empty log
proves current app state. Read "interactive" for examples.
