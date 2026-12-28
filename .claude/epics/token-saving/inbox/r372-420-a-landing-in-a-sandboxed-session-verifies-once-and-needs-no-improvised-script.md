# Report r372: 420-a-landing-in-a-sandboxed-session-verifies-once-and-needs-no-improvised-script.md

- Task: 420-a-landing-in-a-sandboxed-session-verifies-once-and-needs-no-improvised-script.md
- Written: 2026-12-28T13:02:43.533Z
- From session: token-saving-420

# 420 done report (token-saving-420)

Outcome: all planned steps done (@backend, manager review on-track m063, @reviewer--cold-review SUCCESS, @test pass, @reviewer SUCCESS, q090 loop-back: 2 landing rules restored, re-review SUCCESS, @scribe success). Commit: none yet (uncommitted in worktree task-420, base 56d03dce); land-the-task commits.
Ran: typecheck clean; just check, just lint clean; 33 affected files 874 passed/4 skipped/2 failed (parity.test.ts mirrors, stale until `! pnpm refresh:runtime`); 17 landing/wording files 388 passed/1 skipped after the fix. full verification left to the landing.
Not run: real Claude Code sandbox run (Docker worker): user runs `just verify` in a sandboxed session, expect green with SANDBOX SKIPS 22. The 6-file line in .claude/rules/sandbox-skipped-tests.md, run once on the host.
Plugin 0.16.173 -> 0.16.174; libs rebuilt. land-the-task core 11,982 chars.
Measuring the next landing vs 418 (~92k at landing start, ~131k at merge question): from the session transcript JSONL, record context at landing start and at the merge question (`just context-report <transcript.jsonl>`), number of requests between them, scripts written (expect 0), and usage tokens by type (input, cache_read + cache_creation, output) summed over those requests; price for Opus and Haiku.
Findings: maestro-review-checklist gap (confined reviewer REPL limits) left in scribe/reviewer.1.md for a later run. Brief m063 wrongly listed merge-trust.ts/epics.ts as touched (record lives in lone-test-record.ts).
