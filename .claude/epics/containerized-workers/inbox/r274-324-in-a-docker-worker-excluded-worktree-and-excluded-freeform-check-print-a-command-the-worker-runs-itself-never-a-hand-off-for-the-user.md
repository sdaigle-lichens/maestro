# Report r274: 324-in-a-docker-worker-excluded-worktree-and-excluded-freeform-check-print-a-command-the-worker-runs-itself-never-a-hand-off-for-the-user.md

- Task: 324-in-a-docker-worker-excluded-worktree-and-excluded-freeform-check-print-a-command-the-worker-runs-itself-never-a-hand-off-for-the-user.md
- Written: 2026-12-17T15:16:54.387Z
- From session: containerized-workers-324

# Task 324 done report

**Outcome:** done, committed on task-324 as 2630974ce02312de61f4bd4604808b0dec3bedd9 (parent a7e18d8b). Plugin 0.16.99 -> 0.16.100.

**What changed:** in a Docker worker, `excluded worktree` and `excluded freeform-check` print `node <main>/.claude/scripts/maestro-task-status.cjs --project <main> <id>` with no leading `! ` (helper `workerRunsItself` in protected-plugin.ts, called first in protectedCommandWithWhy). Every other id, in a container too, and every host line print byte-identical. Step 2 template line, help-comment clause, regenerated libs, mirrors and STEPS (host refresh:runtime, q053), docs in maestro-architecture and workers-and-landing.

**Run on it:** `pnpm --filter maestro exec vitest run` on parity, orchestrator-template-commands, protected-copy-docker-324 (33 tests, new), protected-copy-289, protected-copy-floor-319, excluded-merge-289 → 6 files, 164 passed, 0 failed; `pnpm --filter maestro typecheck` exit 0. Full verification left to the landing (the merge turn's `tested --base`).

**Criterion 1 in practice (this run, before the fix):** `excluded worktree` printed `! node /home/worker/.claude/plugins/cache/maestro/maestro/0.16.99/scripts/maestro-task-status.cjs --project /Users/samueldaigle/Documents/gits/maestro worktree`; run without the `! ` per the settled direction, it printed "this session already works in worktree /Users/samueldaigle/Documents/gits/maestro-task-324 (branch task-324) — keep using it", with no second worktree and no STOP.

**Criterion 7, task 321 (hooks fire once), from this worker's own Docker session log** (.claude/maestro_sessions/bfc5d791-…/log.jsonl, 285 lines): the session logger wrote exactly one line per tool call. Per origin, log lines vs the subagent's own reported tool_uses: maestro:backend 72/72, test 48/48, scribe 38/38, maestro:reviewer 35 vs 36 reported. Lines that look repeated are distinct parallel calls whose logged text is cut to the same prefix, e.g. test at 15:08:01.508Z/.509Z/.508Z/.512Z/.514Z, each `Bash(cd '/Users/samueldaigle/Documents/gits/maestro-task-324' && )`, matching parallel Bash calls, not one call logged twice. For the approval guard, channel-write guard, secret guard and session cleanup individually: no source found. The session log records no per-guard lines, so whether each guard fired once is not confirmed here.

**Criterion 7, task 322 (tested --base in the container):** pending. It is this task's own merge-turn `tested --base` run; I will quote its tested record in the Merge request.

**Findings:**
- `git commit` printed "error: Unable to create '/Users/samueldaigle/Documents/gits/maestro/.git/packed-refs.lock': Read-only file system", but the commit landed and task-324 moved to 2630974c (verified with rev-parse). Probably harmless noise from ref packing on the read-only main .git; possibly worth a ticket to quiet it.
- The reviewer noted the freeform-check end-to-end test drops `--project <root>` before running; only the worktree line is run exactly as printed (the freeform-check text is checked exactly).
- The branch changes host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json): the merge needs the user's recorded answer (host-run-change).
- Version rule for the merge turn: every change under plugins/maestro/ patch-bumps plugins/maestro/.claude-plugin/plugin.json; 0.16.100 here, to re-bump on the host if main moved past 0.16.99.

**Post-mortem:** clean session, nothing recorded.

**Suggested ticket changes:** none.
