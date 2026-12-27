# Report r366: 416-a-finished-task-s-channel-folder-is-cleaned-up-by-hooks-with-no-claude-call-and-unread-messages-are-never-lost-silently.md

- Task: 416-a-finished-task-s-channel-folder-is-cleaned-up-by-hooks-with-no-claude-call-and-unread-messages-are-never-lost-silently.md
- Written: 2026-12-27T19:13:40.871Z
- From session: token-saving-416

416 done. Commit b1b12d04 on task-416 (base 0b5f3f2b).
Run on it: 12 affected test files (incl. parity.test.ts after host refresh) 296/296 pass; typecheck, just check, just lint clean at final review. full verification left to the landing.

Outcome: cleanFinishedScopes (apps/maestro/src/core/finished-scopes.ts) called by SessionEnd .cjs/.sh (scope read before endSessionState), SessionStart heartbeat, plain finish-worker. Finished = done, not unmerged, landing merged; or no landing record + no task-<NNN> branch (or ref store unreadable -> keep) + 24 h idle. Keeps on pr-opened/refused, live/starting owner, unreadable tracker/state; container only own scope. Removal via no-follow-fs, link -> link-refused, run stops. Pinned sandbox-exempt finish-worker stays git only (330), prints notice only. Sweep ages out loose files at 14 d, keeps skill-gap reports. New `maestro-task-status.cjs gap-reports [--drop <path>...]`; one-line notice only in finish-worker, boundary <slug> end, done outside an epic. Hooks print nothing (tests pin stdout/stderr ""). plugin.json 0.16.168 -> 0.16.169; libs and mirrors refreshed; guard-design row 45, finished-scopes.ts in guarded-files.txt.

Session-end reason: closed host session -> prompt_input_exit (/exit) or other (kill/pane close), both resumable (from logs). Closed Docker worker pane: not observable in the container; leftover worker session folders have no session_end line and a never-reset heartbeat, consistent with the container being killed with no SessionEnd. Host check: `herdr pane close` on a worker, then look for a session_end line in that worktree's .claude/maestro_sessions/<id>/log.jsonl before the worktree is removed.

Instruction text: none added. Orchestrator template, manager skill + references, agent files: no diff vs 0b5f3f2b; counts identical before and after (template 27,332; manager skill 13,744; references 1,603/7,964/3,814/3,093/18,795/9,081/1,774/5,744/1,735/5,476/8,816/10,369/3,150/4,698/2,995/8,535/6,043/12,487; agents backend 1,146, frontend 1,005, infra 1,881, mobile 1,175, plan-reviewer 7,703, refactor 3,511, reviewer 4,230, scribe 7,886, test 2,564).

Hook time on a copy of 100 channel folders (1,086 files): first run 24 ms (cleans 98 folders down to 69 files), then about 4 ms (old sweep 1.5 ms). Measured before the no-follow rewrite; not re-measured.

Host live check: in /Users/samuel-d/Documents/gits/maestro/.claude/channels run `find . -type d | wc -l` and `find . -type f | wc -l` before and after the first new session; list undelivered with `find . -path '*/.consumed' -prune -o -path '*/.context' -prune -o -mindepth 3 -type f -print` (expect ~69 files plus any live task); `node .claude/scripts/maestro-task-status.cjs gap-reports` lists the ~18 unhandled skill-gap reports.

Findings / open:
- sweep() and dropGapReports still act by path (row 45, not covered); follow-up ticket suggested to move both onto no-follow-fs.
- gap-reports --drop matches dropped paths by file name only; two same-named paths across scopes can be misreported (follow-up).
- A main-checkout branch not named task-<NNN> is not detected (accepted limit).
- Link-swap tests are Linux-only; macOS race narrowed, not closed (guard-design accepted limit).
- code-graph extract/apply/stamp for maestro-architecture and guard-design blocked: ast.json written by code-graph 0.3.78, container runs 0.3.75. Rerun after update.
- File size: maestro-task-status.cjs (~5.1k lines) grew, not split.

Post-mortem: p156 (builder skipped guard-design on guarded files, 2 extra loops), p157 (cold review missed by-path race until round 3), p158 (main-checkout branch edge missed), p159 (SessionEnd teardown order, pinned finish-worker path).
Version rule: plugins/maestro changes bump plugin.json patch; applied on the branch (0.16.169); host re-checks against the default branch in the merge turn.
