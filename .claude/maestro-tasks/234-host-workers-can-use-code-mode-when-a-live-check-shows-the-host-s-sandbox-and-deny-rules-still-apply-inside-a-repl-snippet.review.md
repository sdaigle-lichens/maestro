# 234 review (round 1): commit stop

## Changed

- `.claude/skills/maestro-architecture/sub-concepts/hooks.md` (worktree /home/superadmin/gits/maestro-task-234, branch task-234): a new paragraph "Why code mode stays Docker-only for host workers (`234`)" after the Code Mode REPL section, and a pointer to it in the approval-guard row's Docker-only sentence. No source, plugin, lib or mirror file changed.

## Did

- Live check (user, three runs): deny rules enforced inside a REPL snippet (Read, Write, Bash cat); a snippet's Bash cannot start the sandbox (`apply-seccomp ... nested userns ... CAP_SYS_ADMIN`, fails closed). Ticket step 3 applies; manager agreed (r026).
- @scribe: recorded the result, the reason, the unchecked cause (code mode vs launch environment) and the main-checkout hook block in the hooks sub-concept.

## Deviations from the ticket

- None in direction: step 3 branch taken as the ticket prescribes. Acceptance criteria for step 2 (guard, launch, app wording) and the plugin bump, libs, mirrors and parity test do not apply, since no plugin file changed.

## Verified

- Base commit 81caa384 (HEAD before the commit). Docs-only diff, nothing run on it yet. Full verification left to the landing (step 6 `tested` run after the rebase).

## Proposed commit message

```
docs(skills): record why code mode stays Docker-only for host workers (234)

A live host check showed deny rules are enforced inside a REPL snippet,
but a snippet's Bash cannot start the sandbox (nested userns, fails
closed), so the sandbox read block is not shown to apply on the host.
Whether code mode or the launch environment causes that is unchecked.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge plan (merge stop)

- Commit approved and made; rebased by the user onto main 4bd6c582. Branch tip: f3bd7d9f.
- Full verification: `pnpm verify` via `tested --base 4bd6c582` on f3bd7d9f, exit 0. Full verification green on it; the merge skips its own run on identical code.
- `merge-plan`: READY, BEHIND 0, merges=clean. One step: `maestro-task-status.cjs merge` (merges task-234 into main with --no-ff, removes the worktree, deletes the branch, records the landing). It is SANDBOX-BLOCKED from the worker, so the user runs it with the bang prefix.
- Only bookkeeping local changes (epic state, inbox, post-mortem, this review file, status.json): the merge commits them itself. No stash needed.
