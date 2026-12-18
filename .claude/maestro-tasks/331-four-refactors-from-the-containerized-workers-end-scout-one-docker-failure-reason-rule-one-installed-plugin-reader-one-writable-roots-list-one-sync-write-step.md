# Four refactors from the containerized-workers end scout: one Docker failure-reason rule, one installed-plugin reader, one writable-roots list, one sync write step

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The epic's end-boundary refactor scout (saved in the epic's boundary/end-1/code-graph-refactor-scout.md) proposed 23 changes; the user picked these four. Each is a code change with tests; nothing user-visible changes except where item 1 picks one rule for a message. Claims below are the scout's, assumed, unverified: confirm each in the code before changing it, and if one is wrong say so in the done report and skip it.

1. Docker failure reasons. worker-prune.ts writes the reason for a failed docker call as its first line (in three places), while worker-services.ts has a `firstLine` helper that actually returns the last non-empty line. Pick one rule for which line of a docker failure is shown (choose the line that names the actual error, and say why in the done report), put it in one shared helper with an accurate name, and use it in both files.

2. Installed-plugin reader. approval-guard.ts (installedMaestro) and protected-plugin.ts (recordedInstall) each read and parse the installed plugins record for the maestro entries, but from different roots (the script base's home against the user config folder). This is security code. First decide whether the different root is deliberate (for example the guard must not trust an overridable config folder). If deliberate: keep two roots, share the parsing, and state the reason in a comment. If not: one reader that takes the root as an argument. Follow the project's guard-design rules (fail closed, trust nothing by name).

3. Writable-roots list. protected-plugin.ts builds the list of folders a sandboxed session of this checkout can write twice (in protectedPluginCopy and in sessionWritableRoots). Move it into one helper used by both, with a test that both callers get the same list, so the two can no longer drift apart.

4. Report and handoff sync. report-sync.ts and handoff-sync.ts repeat the tracking derivation, the known-hashes build and the write-and-record step almost line for line. Move these into sync-decision.ts and call them from both.

5. Added 2026-12-17 with the user, after 330's merge: the merge's ignored-paths check (an ignored file that exists only in the task worktree makes `merge` refuse unless `--accept-ignored`) refused 330 over `apps/.DS_Store`, a macOS Finder file that nothing depends on. The check skips operating-system junk files (`.DS_Store` at least; `Thumbs.db` and `desktop.ini` if the check has one place for such names) and still refuses any other ignored file.

6. Added 2026-12-17 with the user, after 330's clean-up: the sandboxed `finish-worker` deleted the task worktree's files but could not remove its `.git/worktrees` entry (read-only in the sandbox), so git listed the worktree as prunable. The pinned sandbox-exempt `finish-worker` then refused ("the worktree of task-330 ... is not the task's own verified worktree"), because the verified-checkouts list skips a worktree whose folder is gone. When the task's worktree folder is missing and git marks it prunable at exactly the task's expected path, the exempt form prunes that stale entry (`git worktree prune`, nothing forced) and goes on to `git branch -d`; every other refusal stays.

The plugin libs that are generated from these sources must be rebuilt, the plugin version bumped (patch), and the tracked runtime refreshed.

## Acceptance criteria

- [ ] One helper decides which line of a failed docker call becomes the reason, used by worker-prune and worker-services, with a test showing which line a multi-line docker error gives; the done report names the rule chosen and why
- [ ] approval-guard and protected-plugin read the installed plugins record through shared code; whether the different root is deliberate is decided and written down (in a comment if it stays), and the guard's existing tests still pass
- [ ] protected-plugin builds the sandboxed-session writable roots in one place, with a test that protectedPluginCopy and sessionWritableRoots use the same list
- [ ] report-sync and handoff-sync share the tracking, known-hashes and write-and-record steps from sync-decision.ts; their existing tests pass unchanged
- [ ] The merge's ignored-paths check no longer refuses over a `.DS_Store` (or other OS junk file) that exists only in the worktree, and still refuses any other ignored file (tests)
- [ ] The sandbox-exempt `finish-worker` finishes a worker whose worktree folder is already gone (git lists it prunable at the task's expected path): it prunes the stale entry and deletes the merged branch, and still refuses a worktree at any other path or a branch not merged (tests)
- [ ] Any scout claim found wrong is named in the done report and left alone
- [ ] Plugin version bumped (patch), libs rebuilt, refresh:runtime run for the worktree, the parity test passes, and the full verification at landing is green

## Touched surfaces

- apps/maestro/src/core/worker-prune.ts, worker-services.ts (and a shared helper module, owned by this task)
- apps/maestro/src/core/approval-guard.ts, protected-plugin.ts
- apps/maestro/src/core/report-sync.ts, handoff-sync.ts, sync-decision.ts
- plugins/maestro/scripts/lib/*.cjs (generated) and the .claude/scripts mirrors
- tests under apps/maestro/test
- plugins/maestro/.claude-plugin/plugin.json (version, shared)
- Merge order: after 330 (blockedBy); 330 also changes protected-plugin.ts, so this branches from 330's merge

## Blocked by

- `330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q066 (2026-12-17T19:07:18.815Z)

Question:

> # Task 331: host refresh:runtime needed
>
> The plugin changes for task 331 are complete and reviewed (plugin 0.16.107; the rebuilt libs are maestro-epic, maestro-session, maestro-skill-availability and maestro-worker-runtime, plus the hand-written plugins/maestro/scripts/maestro-epic.cjs). This container can't write .claude/scripts, so please ask the user to run this on the HOST:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-331 refresh:runtime
>
> Until it runs, the parity test's two stale-copy checks fail (maestro-session.cjs and maestro-epic.cjs mirrors); all other affected tests pass. Once it has run, I'll re-run the parity test and the affected tests, then ask for the commit stop.
>
> What I need decided: please confirm once the user has run it.

Answer:

> The user ran on the host: pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-331 refresh:runtime && git -C /Users/samueldaigle/Documents/gits/maestro-task-331 restore .claude/settings.json (the restore undoes the hook block refresh re-adds, p069). Re-run the parity and affected tests, then continue to the commit stop.
