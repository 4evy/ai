---
description: Sync the GitHub base branch, fetch with jj, and rebase conflict-free
---

# Rebase the local stack onto its remote base

Update the selected remote base, then rebase the current stack, including
working-copy changes. Follow repository instructions and the user's scope.
Invoking this command authorizes a fork-base sync, not a force reset, a push
of local work, or changes to pull requests.

## Identify the base

1. Run `jj st`, `jj diff`, and `jj git remote list`. Inspect the stack and
   record the working-copy change ID and operation ID for recovery. Preserve
   uncommitted changes without stashing, discarding, or committing them. If
   this isn't a Jujutsu repository, stop; don't initialize one or use Git
   rebase.
2. Use the requested remote, or `origin` if present. Resolve ambiguity before
   making changes. Take the host and repository from the remote URL. Pass
   `--hostname <host>` and the explicit repository path to every `gh api`
   call so `gh` doesn't select a fork's upstream by default.
3. Read `fork` and `default_branch` with `gh api repos/<owner>/<repo>`. For a
   fork, also read `parent.full_name` and `parent.default_branch`. If the
   default is `main` or `master`, use it. Otherwise list branches and use the
   sole existing `main` or `master`; ask if both or neither exist. Verify the
   branch exists. An API, network, or authentication error proves neither
   that a branch is missing nor that the repository isn't a fork.

## Sync a fork, then fetch

Skip the merge for a confirmed non-fork. For a fork:

1. Inspect the parent's branches. Prefer the matching name. If upstream
   renamed the branch, use its verified `main` or `master` default. Resolve
   ambiguity, then read the SHA from
   `repos/<parent>/branches/<upstream-branch>`.

2. Merge that SHA on GitHub **before fetching locally**. Pass the fork branch
   explicitly to preserve fork-only commits even when branch names differ:

   ```sh
   gh api --hostname <host> --method POST repos/<owner>/<repo>/merges \
     -f base=<fork-branch> -f head=<upstream-sha>
   ```

3. Verify `repos/<owner>/<repo>/compare/<upstream-sha>...<fork-branch>`
   reports `ahead` or `identical`. An already-current fork is fine. After a
   denial, conflict, or uncertain response, inspect remote state. Don't fetch
   or rebase until the sync is confirmed. Ask before destructive action or
   when more permission is needed; never force-update the fork.

Run `jj git fetch --remote <remote>`. Resolve `<branch>@<remote>` to its full
commit ID and match it to the remote branch's current SHA. Use that ID, not
a stale or assumed bookmark.

## Rebase and verify the stack

1. Inspect `<base-id>..@` and record its change IDs. If empty, report that
   work is current. Otherwise run `jj rebase -r '<base-id>..@' -d <base-id>`
   to preserve dependencies. Don't force immutable history, abandon commits,
   or include unrelated stacks. Inspect state after a failure.
2. Find conflicted revisions in the affected stack with `jj log` and
   `conflicts()`, even if rebase exited successfully. List files with
   `jj resolve --list -r <change-id>`. Work from oldest ancestor to newest
   descendant. Use `jj edit <change-id>` and edit the files, or use a
   supported `jj resolve -r <change-id>` tool. Integrate both sides' intent;
   don't just pick a side or delete markers. Run `jj st` after each resolution
   to update descendants and recheck the stack.
3. Return with `jj edit <original-id>`. Verify that the new base is an
   ancestor and no affected revision remains conflicted. Ask about any
   conflict whose intent is unclear; identify the unresolved files and don't
   claim completion.
4. Run checks for the resolved code. Finish with `jj st` and the stack
   graph. Report the remote, base branch, fork sync outcome, destination ID,
   conflicts resolved, and checks you ran.
