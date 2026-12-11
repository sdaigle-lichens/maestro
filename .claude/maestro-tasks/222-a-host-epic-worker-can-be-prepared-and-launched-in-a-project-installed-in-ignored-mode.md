# A host epic worker can be prepared and launched in a project installed in ignored mode

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Rewritten in the ticket review (2026-12-10) to what task 244 left open. Task 244 (merged as aba0cac)
made `maestro-task-status.cjs worker-worktree` work in a project installed with
`--ignore-mode ignored` (`/.claude/` in `.git/info/exclude`): it copies an ignored task file and the
git-excluded `.claude` content into the new worker worktree, writes the commit grant, and `ready`'s
prepare line says the file will be copied. The original report (project acces-portail-email, plugin
0.16.5: every prepare step refused because the task file could not be committed) is fixed by that.
Rebase on 244 and finish these, which its worker reported as follow-ups:

1. **No symlink back into the main checkout.** In ignored mode worker-worktree copies an absolute
   symlink that points into the main checkout as is, so a worker's edits through it reach main. It
   must not: copy the target, re-point the link into the worktree, or refuse it with a message naming
   the link, whichever keeps the worker's runtime working. Say which and why.
2. **A dangling symlink warning is repeated.** The "NOT copied" warning for a dangling copied symlink
   is printed on the first worker-worktree run only; a second run then reports ready. A re-run must
   repeat the warning until the cause is gone.
3. **Decide what else a worker needs.** It is unchecked whether a worker needs the ignored
   `.claude/agent-forks.json` and `concept-skills.json`, which are not copied. Decide from the code
   which runtime paths read them in a worker session and record the answer. Copy them only if a
   worker needs them. Never copy the records: `status.json`, claims, epic state, channels and
   `maestro_sessions` are always read from the main checkout (the task-queue skill's one-source rule).
4. **Proven end to end.** Start one live Claude session in an ignored-mode worktree prepared by
   worker-worktree: it gets its hooks, orchestrator skill and scripts, claims its task, runs in its
   own worktree and commits on its task branch with the grant. Also add a test for the 1 MiB
   `git ls-files` output overflow, which has none yet.
5. **One launch path.** Managers in that project launched workers from the main checkout as a
   workaround; those worktrees had no `.claude/maestro-tasks/` and no commit grant. Make the
   maestro-manager skill and `ready` name only the worker-worktree path, and check that no text still
   tells a manager to launch from the main checkout in ignored mode.
6. **Docker path.** Check `maestro-worker-runtime.cjs run` (it makes its own worktree and mounts the
   repo) in an ignored-mode project, and fix it or name the cause if it fails.

Tracked mode must not change: an uncommitted task file that git does not ignore is still refused.
Re-running the prepare step stays idempotent and keeps existing local settings and the commit grant.
The change is in published plugin code, so it includes tests for both modes, a plugin patch bump,
regenerated libs and their mirrors, and the docs that describe the prepare step (maestro-manager
skill, task-queue skill), including messages in source code.

## Acceptance criteria

- [ ] A symlink into the main checkout is never copied as is into a worker worktree; the chosen handling is tested and explained in the task notes
- [ ] A second worker-worktree run repeats the "NOT copied" warning for a dangling symlink and does not report ready without it (test)
- [ ] The task notes say whether a worker needs `agent-forks.json` and `concept-skills.json`, from the code, and they are copied only if it does; no queue or epic record is copied
- [ ] One live session in an ignored-mode worktree starts with its runtime, claims its task and commits on its branch (recorded check, or exact host steps for the user if the worker cannot run it); the 1 MiB `git ls-files` overflow has a test
- [ ] The manager skill and `ready` name one launch path, worker-worktree, for ignored-mode projects
- [ ] The Docker launch is checked in ignored mode and works, or the cause and the fix are named
- [ ] Tracked mode behaves exactly as before; re-running the prepare step is idempotent (tests)
- [ ] Full suite green; plugin version bumped (patch), libs regenerated, `pnpm refresh:runtime` run, parity test passes; maestro-manager and task-queue skills updated

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs and its source under apps/maestro/src/core/plugin-entries (worker-worktree prepare, `ready` launch commands)
- apps/maestro/src/core/worktree-footprint.ts (`provisionExcludedDirs`) and 244's ignored-file copy
- plugins/maestro/scripts/maestro-worker-runtime.cjs (Docker launch, check)
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated, shared)
- plugins/maestro/skills/maestro-manager/SKILL.md and .claude/skills/task-queue
- Overlap with 218 on the same prepare path (the commit grant): parallel OK, merge order 218 then this task, which rebases. Merges after 256 (worker launcher) and after 293 (same prepare path: it corrects the commit flow), rebasing onto both (user, 2026-12-11; 291 no longer touches this path). Version and libs overlap every open plugin task: whoever merges second rebases and rebuilds

## Manager direction

- Ticket review (2026-12-10): the earlier directions (2026-12-04 drop of copying records, 2026-12-05 report from plugin 0.16.17, 2026-12-07 narrowing after 244) are all folded into the text above; the original "reported working from the main checkout" data point was contradicted by the 2026-12-05 report and is no longer a launch path.

## Blocked by

- `293-a-host-worker-s-commit-takes-218-s-fallback-on-the-error-claude-code-s-sandbox-really-gives.md`
