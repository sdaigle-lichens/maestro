# Question q060: 388-a-docker-worker-s-host-merge-runs-as-one-sandbox-exempt-command-and-the-git-config-lock-stop-only-blocks-commands-that-write-git-config.md

- Task: 388-a-docker-worker-s-host-merge-runs-as-one-sandbox-exempt-command-and-the-git-config-lock-stop-only-blocks-commands-that-write-git-config.md
- Question file: .claude/maestro-tasks/notes/388-question-test-handoff.md
- Written: 2026-12-21T22:32:31.855Z
- From session: token-saving-388

# 388 — @test round 3 ended with an unrouted HANDOFF label

@test (round 3, adding the tests @reviewer and @reviewer-cold asked for) ended `HANDOFF: reviewer/test.3.md`, a channel path rather than a label. No condition edge out of @test in the Backend workflow matches it (its conditions: "FAIL: backend code (a test exposes a defect)", "FAIL: same defectClass as the previous two backend rounds ..."); its success edge goes to @reviewer.

What its report says: no backend defect found; new tests for the no-op set-aside push, the stash-missing restore, the duplicate-stash refusal, autoSetupMerge and mark-merged cases all pass (docker-set-aside-388 14/14, config-lock-388 7/7, landing-cleanup-282 green); the only failure is worktree-merge 076, a stale .claude/scripts mirror fixed by the host's pnpm refresh:runtime; it wrote its payload to the reviewer channel (reviewer/test.3.md).

One open design point it raises for @reviewer: the "more than one maestro-merge stash" refusal leaves the set-aside files stashed (both entries kept, nothing restored) rather than restoring them.

Decision needed: may I treat this as the success edge and resume @reviewer with reviewer/test.3.md? If unanswered I would take the success edge to @reviewer (the report is unambiguous success). Alternatives: resume @test for a corrected HANDOFF line first, or stop.
