# Report r103: 463-the-settings-page-test-survives-a-slow-first-load-and-one-failed-mount-cannot-fail-the-others.md

- Task: 463-the-settings-page-test-survives-a-slow-first-load-and-one-failed-mount-cannot-fail-the-others.md
- Written: 2027-01-01T23:44:18.075Z
- From session: manager-sidebar-463

Outcome: done
Task: 463-the-settings-page-test-survives-a-slow-first-load-and-one-failed-mount-cannot-fail-the-others.md
Commit: 8c77629e9d7e882bd3a67785e0a5a3fd924b9a80 (branch task-463, parent b396bccf). Commit approval r102: the user's recorded answer.
Files: apps/maestro/test/renderer/maestro-settings-page-456.test.ts; apps/maestro/.claude/skills/fast-test-suite/SKILL.md (+4, renderer mount warm-up note).
Workflow: Tests: @test, @reviewer, @scribe, all SUCCESS. Reproduction gate: q014, option A.
Ran on the committed tree (13545f4f, same content as 8c77629e): `just typecheck` exit 0; `just lint-file` exit 0; `just affected-tests` 436 passed in 7 files; the file alone 37/37; test/renderer/ three times, 719/719 each.
Reproduction: forced slow first mount, 37/37 fail before and 1/37 after. Forced failed first mount, 1/37 before and after. Forcing code removed.
First test: 20.36 s before, 149 ms after (same machine).
Full verification left to the landing.
Findings: the cascade cause is an abandoned mount holding act() open; the ticket's assumed late render into a shared root was not the cause. The shared test config, app code and plugin files are unchanged; no version bump.
Open: a timed-out test body can still read the module-level host after its mount resolves (the reviewer judged it not a defect). The GlobalDocsIndex "reading 'sections'" stderr message (test "does not pull back...") is out of scope, left alone; a possible follow-up ticket.
Post-mortem: none (one planned reproduction-gate question, no loop-backs).
Git printed a "packed-refs.lock: Read-only file system" warning during the commit; the branch ref was still updated.
