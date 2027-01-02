# Question q014: 463-the-settings-page-test-survives-a-slow-first-load-and-one-failed-mount-cannot-fail-the-others.md

- Task: 463-the-settings-page-test-survives-a-slow-first-load-and-one-failed-mount-cannot-fail-the-others.md
- Question file: .claude/maestro-tasks/notes/463-the-settings-page-test-survives-a-slow-first-load-and-one-failed-mount-cannot-fail-the-others.question.md
- Written: 2027-01-01T23:05:01.563Z
- From session: manager-sidebar-463

# 463 question: the reproduction shows a different cascade cause

Blocked: @test stopped at the task's reproduction gate ("if the reproduction shows another cause, stop and report it"). HANDOFF: blocked. No test edited; tree clean.

Reproduction (this machine, the file run alone):
- Baseline: 37/37 pass; first test takes 20.36 s.
- Forced slow first mount (4 s delay, 2 s limit): 37/37 fail. The log says "You seem to have overlapping act() calls", and later tests see an empty root. The timed-out mount keeps an act() scope open, and that breaks every later mount. This is more than the assumed late render into the next test's shared root.
- Forced failed mount (prepare throws): 1 fails, 36 pass. No cascade.

Options:
A. Extend the approach: keep the task's changes (load the route tree outside a test's time limit; one host and root per mount; an ended mount renders nothing), and also make each mount await its own act() scope inside this test file, with afterEach waiting for or cancelling that mount, so an abandoned mount can't hold act open. Still test code only, same 37 tests and assertions, shared config unchanged.
B. Apply only the approach the task lists. The slow first load goes away, but a forced slow mount can still cascade through act overlap. The criterion "after it, only the forced test fails" would not be met for a slow mount.
C. Stop and re-plan the task.

Pick: A. Otherwise assumed: A. Resume the same @test agent with it.
Side note, not in scope: a GlobalDocsIndex "reading 'sections'" message on stderr shows up in the baseline run (test "does not pull back..."). Left untouched.
