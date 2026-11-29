---
description: Review current changes and commit each domain separately with jj
---

# Commit changes by domain

Create one Jujutsu commit per purpose. Follow repository conventions and any
scope the user supplied. Do not push, move bookmarks, or rewrite history.

1. **Inspect the working copy.** Run `jj diff` and `jj st`. Read the full
   diff, including added files and any truncated output. Inspect surrounding
   code to distinguish intended changes from accidents. Stop if this isn't a
   Jujutsu repository; don't initialize one or fall back to Git. If nothing
   changed, report that instead of creating an empty commit.
2. **Group changes by purpose.** Keep a behavior change with its tests, docs,
   and generated files, even across directories. Separate unrelated changes
   even within one file. State the domains and proposed subjects in dependency
   order. Clarify uncertain ownership or scope; leave unrelated work intact.
   Stop for unresolved conflicts or suspected secrets.
3. **Commit one group at a time.** Use
   `jj commit -m "scope: summary" -- <paths-or-filesets>`. Paths select whole
   files. For a mixed file, select hunks with `jj commit --interactive` and a
   supported diff editor. If you can't select hunks safely, ask; don't
   overwrite files or combine groups. Use an unscoped `jj commit` only if all
   remaining changes belong together. Don't substitute `git commit`,
   `jj describe`, `jj squash`, or `jj split`.
4. **Verify before continuing.** After each commit, inspect `jj st`, `jj diff`,
   and the commit itself. Confirm the intended changes landed and the rest
   remain. After a failed or uncertain command, inspect state before acting;
   don't repeat the commit blindly. Finish with `jj st` and report commit IDs,
   subjects, remaining changes, and blockers.
