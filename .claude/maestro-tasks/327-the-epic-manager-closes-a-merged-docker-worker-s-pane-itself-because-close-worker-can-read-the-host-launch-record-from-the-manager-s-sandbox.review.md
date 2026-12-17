# Task 327: manager review brief (round 1)

## Goal
Let a sandboxed host manager session read, but never write, the host launch records, so `close-worker` can close a merged Docker worker's pane itself.

## Deviations
- The cause was confirmed from the code and from the manager's own sandbox config (per q052), not by a live refusal. The host check is still owed after `/maestro-update`: the manager runs `close-worker` on a merged Docker worker.
- `maestro-sandbox-allow.cjs` is unchanged. The installer already writes the worker entries itself, so the new entry follows that same path.

## Decisions
- The entry is `~/.config/maestro/launches`, or the folder `MAESTRO_LAUNCHES_DIR` names when set (the same override `launchesDir` uses). It goes into `settings.local.json` under `sandbox.filesystem.allowRead` ONLY. It is never added to allowWrite, and the whole `~/.config/maestro` folder (keys, approvals) is never added.
- Uninstall removes it from allowRead only. A user's own allowWrite entry for the same folder is left alone.
- The guardrails scope hook (claude-tools `guardrails.mjs`) honours `~/`-expanded allowRead entries for reads. Its code confirms this, so the same entry also stops the hook from refusing the manager's reads of that folder.
- The unreadable-record `NOT closed` message (`UNREADABLE_LAUNCH_FIX` in merge-trust.ts) now names `/maestro-update` and says to run `close-worker` again. Stopping the session by hand is offered only if the user declines. A missing record, or one that says host, still refuses as before.

## Touches
- apps/maestro/src/core/install.ts (`launchesAllowReadEntries`, `removeSandboxAllowRead`), apps/maestro/src/core/uninstall.ts, apps/maestro/src/core/merge-trust.ts, apps/maestro/src/core/worker-delivery.ts
- plugins/maestro/scripts/maestro-install.js, maestro-uninstall.js; the rebuilt lib maestro-epic.cjs; plugin.json 0.16.99 -> 0.16.100
- published docs: maestro-install (SKILL.md, references/sandbox.md), maestro-update, maestro-manager
- tests: the expectations in channel-allow-rule and workers-cache-allow-248 were updated. The new tests are next, from @test.
- developer skills: left to @scribe

## Sibling impact
- 326 is blocked by this task, because both change worker-delivery.ts (only the refusal message here).
- With 324 and 325 in parallel, whichever merges second rebuilds the libs, re-bumps the patch and re-runs parity.
- The user runs `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-327 refresh:runtime` once, before the commit stop.

## Questions
None.

## Commit request

Commit on task-327 (base a7e18d8bd623a122b18fa79ff5c7d9d4583b8b89). Files: every path git status lists in the worktree, 25 files, all the task's own: source, tests, plugin scripts and docs, the rebuilt lib and its mirror, plugin.json, .claude/maestro.json runtimeVersion (from the refresh), developer skills, scribe-output.

Verified: after the host refresh:runtime, parity plus the 8 affected test files passed (9 files, 271/271 tests). Type check passed. Full verification left to the landing (the tested run of the merge turn).

Ticket note (q054): criterion 4's wording about a missing record did not match the existing, intended behaviour. A missing record with a Docker epic still closes, per task 280. It is read as "a host or unreadable record still refuses".

Proposed message:

```
fix(maestro): let a sandboxed manager read host launch records so close-worker closes Docker panes (task 327)

Install and update add ~/.config/maestro/launches (or MAESTRO_LAUNCHES_DIR)
to sandbox.filesystem.allowRead only, never allowWrite and never
~/.config/maestro as a whole. Uninstall removes it. The unreadable-record
NOT closed message now names /maestro-update as the fix. Plugin lib
rebuilt, mirrors refreshed, plugin 0.16.100, developer skills updated.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge-turn commit request

Commit stop for task-327's current commit 9ca7a6d91346f8b10a8461548407b34579a0bc95 (merge turn). Plan, under this approval:
1. git -C /Users/samueldaigle/Documents/gits/maestro-task-327 merge 94df9cd3aaa8536cb9d6394857dbbdef2da3c76e (no rebase).
2. Resolve conflicts in the worktree, expected in plugin.json, the rebuilt libs and the .claude/scripts mirrors. Re-bump plugin.json to 0.16.101, rebuild the libs, and git commit with the default merge message: "Merge commit '94df9cd3' into task-327".
3. Ask once for the host refresh:runtime, re-run parity, then run the tested full suite with --base 94df9cd3.

## Merge request (merge turn)

Merge task-327 at cecb4036cd48fbbf1f4aff5ffc1c192e5e2bd415 into the default branch, on the host.
- This commit merges 94df9cd3 (the handed commit) into 9ca7a6d9. The only conflict was the generated scribe-output/workers-and-landing.ast.json, resolved by code-graph extract and apply.
- plugin.json is bumped to 0.16.101 and the libs rebuilt. The host refresh:runtime has run, and parity plus the affected tests passed (4 files, 139/139).
- Full verification green on it: `tested` ran pnpm verify on cecb4036, which contains 94df9cd3. It exited 0 and is recorded GREEN. Log: .claude/logs/verify-20261217T155458.log.
- The branch changes host-run files (.claude/scripts/lib mirrors, .claude/skills/**, .claude/maestro.json), so the merge needs the user's recorded answer for this commit.
- Host command (it prints the exact ! line): node .claude/scripts/maestro-task-status.cjs excluded merge '327-the-epic-manager-closes-a-merged-docker-worker-s-pane-itself-because-close-worker-can-read-the-host-launch-record-from-the-manager-s-sandbox.md', run in /Users/samueldaigle/Documents/gits/maestro.
