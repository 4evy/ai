# Interact with a terminal

Launch your terminal program with {{runTool}}, `pty:true` and `waitSeconds:0`.
Replace the shell in this example with your program:

{{terminalLaunch}}

Inspect the prompt before sending input. Set `columns` and `rows` at launch
or use `resize` later.

## Choose an input action

Pass the returned handle to {{jobTool}}:

- `reply`: Send `data` plus Enter, as in {{reply}}.
- `password`: Send a password plus Enter. Omit `data` for the host's password
  dialog.
- `input`: Send literal bytes, including Unicode text, without Enter.
- `keys`: Send named presses, not held keys. Supported keys: {{terminalKeys}}.
  Modifier support depends on the app's keyboard protocol. Never approximate
  rejected chords.

## Reject stale input

1. Read `screen`. Both screen and input responses include styled rows,
   `screenVersion` and `settled`.
2. If blank or `settled:false`, observe again. `settleMs` sets the quiet
   window; `maxWaitMs` bounds observation. A quiet screen alone does not prove
   readiness.
3. Pass the observed handle and version (`expectedScreenVersion`) in place of
   the placeholders. Save a new `actionId` per intended input:

{{checkedKey}}

## Check dependent keys

Specify the expected screen after each keypress:

{{checkedSequence}}

Replace the handle, version, and regexes. Match text that distinguishes the new
screen. Escape regex metacharacters and backslashes in JSON.

Sequences stop on mismatch, uncertainty, or unstable screens. `screenChanged`
confirms rendering, not acceptance. Inspect `completedSteps`, `error`, the
current screen, and step receipts (`ID:0`, `ID:1`, …). Never retry the sequence
with a new `actionId`. Read "jobs" before resuming.

Reusing an ID retrieves the original receipt even if the payload changed.
Check its state and timestamps: `processed` does not mean a new delivery.
