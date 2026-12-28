# Report r375: 420-a-landing-in-a-sandboxed-session-verifies-once-and-needs-no-improvised-script.md

- Task: 420-a-landing-in-a-sandboxed-session-verifies-once-and-needs-no-improvised-script.md
- Written: 2026-12-28T13:24:23.448Z
- From session: token-saving-420

# 420 done report (token-saving-420)

Outcome: all planned steps done (@backend, manager review on-track m063, @reviewer--cold-review SUCCESS, @test pass, @reviewer SUCCESS, q090 loop-back: 2 landing rules restored, re-review SUCCESS, @scribe success). Commit: 3217a5ce (3217a5ced9c8b378a507ae4963061c2451281e36) on task-420, 47 files, approved commit stop. Host refresh ran before it (parity green).
Ran: typecheck clean; just check, just lint clean; 33 affected files 874 passed/4 skipped/2 failed (parity.test.ts mirrors, stale until `! pnpm refresh:runtime`); 17 landing/wording files 388 passed/1 skipped after the fix. After the refresh, on this tree: typecheck green; 13 affected files incl. parity.test.ts 316 passed, 3 skipped, 0 failed. full verification left to the landing.
Not run: real Claude Code sandbox run (Docker worker): user runs `just verify` in a sandboxed session, expect green with SANDBOX SKIPS 22. The 6-file line in .claude/rules/sandbox-skipped-tests.md, run once on the host.
Plugin 0.16.173 -> 0.16.174; libs rebuilt. land-the-task core 11,982 chars.
Measuring the next landing vs 418 (~92k at landing start, ~131k at merge question): from the session transcript JSONL, record context at landing start and at the merge question (`just context-report <transcript.jsonl>`), number of requests between them, scripts written (expect 0), and usage tokens by type (input, cache_read + cache_creation, output) summed over those requests; price for Opus and Haiku.
Findings: maestro-review-checklist gap (confined reviewer REPL limits) left in scribe/reviewer.1.md for a later run. Brief m063 wrongly listed merge-trust.ts/epics.ts as touched (record lives in lone-test-record.ts).

Moved rules (old core section -> references/): 0 approvals_in_manager request/gate/data-question wording -> approval-request.md; 3+9 rebase STOPPED/REFUSED, conflicting branch -> branch-conflicts.md; 8 FAILED/SANDBOX-BLOCKED/STOPPED PARTWAY, local-file table -> switch-back-blocked.md; 9 CHOOSE/STASH, set-aside/restore-stash, docker-merge 388, unreported stash -> local-changes.md; 6 red suite under manager approval -> red-suite.md; 9 Landed some other way -> landed-some-other-way.md; 9 teardown paragraph -> worktree-teardown.md; merge-turn hand-over -> containerized-worker.md / host-merge-turn.md. New: sandbox-skipped-tests.md. q090: step 6 lockfile list and step 9 "merge never a sandbox exclusion" kept in the core.
Merge needs: the 6-file line (.claude/rules/sandbox-skipped-tests.md) run by the user on the host before the merge question (branch changes plugins/maestro/scripts/maestro-task-status.cjs).
