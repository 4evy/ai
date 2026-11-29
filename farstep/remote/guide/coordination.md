# Coordinate shared work

Before changing shared resources, inspect {{snapshot}} with
{{coordinationTool}}. Omit `target` locally or pass a saved SSH connection ID.
Registries are per user and host. The session's canonical workspace identifies
the project; neither command `cwd` nor scratch work changes it.

## Find active work

The default snapshot includes:

- Unfinished work, unexpired claims, and completed work with live claims.
- Starting, running, or unknown jobs, including persistent jobs with closed
  owners.
- Sessions with current presence, live claims, or nonterminal jobs.

Use {{historySnapshot}} for all stored records, including expired claims.
History neither refreshes nor deletes records. `allProjects:true` spans
projects. Shared job metadata grants neither log access nor process control.

While `pagination.hasMore` is true, follow `pagination.nextCursor` without
changing `history`, `allProjects`, or `limit`. Snapshot offsets apply separately
to each filtered collection. Response budgets can reduce page width; concurrent
changes or claim expiry can shift offsets. Inbox, thread, and event cursors
identify the last returned record instead.

Only an initial actionable snapshot (`cursor:0`) observes native jobs: at most
100 nonterminal records, oldest observation attempts first. Repeated initial
snapshots rotate through unchanged and unavailable jobs too. `updatedAt`
records changes or observation attempts, not liveness. Continuations, history,
inbox, thread, and events read recorded state. For current state, inspect the
specific job. `farstep work list` uses actionable filters without observing
jobs; add `--history` for expired claims and acknowledged handoffs.

## Claim and release work

1. Supply your title in {{createWork}}. Save `work.id`.
2. Claim agreed resource names with {{claimWork}}. Substitute the ID for
   `WORK_ID` and a new ID for each request placeholder. A conflict grants
   nothing. Directories and globs imply no broader ownership.
3. Set `ttlSeconds` for the expected duration. Before expiry, repeat `claim`
   with a new `requestId`. Presence heartbeats do not renew claims.
4. Update `status` or `blockers` with `action:"work"` and `work`. Jobs attach
   automatically with exactly one live claim. Otherwise use {{linkJob}} with
   the exact native helper job name.
5. Set `status:"done"`, then {{releaseWork}}. Reopen completed work before
   reclaiming it. Claims and persistent jobs survive disconnection.

## Share notes or transfer ownership

Use `action:"note"`, `work`, and `body`; reuse the returned thread ID for
replies. Set `recipient` to a registry session ID. Addressed notes remain
shared. Read `inbox` and acknowledge addressed notes.

Use `action:"handoff"` with `work`, `recipient`, and `body` to record a note and
release claims atomically. The recipient must claim the work.

## Recover a mutation

Place fields beside `action`. Set `requestId` before mutating. After an
uncertain result, repeat identical fields and ID; a new ID starts a new
mutation. Keep secrets out of durable purposes, titles, resource names, and
notes.
