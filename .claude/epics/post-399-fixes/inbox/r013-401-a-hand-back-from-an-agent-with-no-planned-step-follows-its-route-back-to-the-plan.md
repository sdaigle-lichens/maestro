# Report r013: 401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md

- Task: 401-a-hand-back-from-an-agent-with-no-planned-step-follows-its-route-back-to-the-plan.md
- Written: 2026-12-26T02:00:15.457Z
- From session: post-399-fixes-401

# 401 done report

Outcome: done. A workflow agent with no planned step that hands back on one of its own edges is now settled and routed from the first unfinished plan step. The target is kept in plan.off_plan_target, with WAIT while its agent runs and ASK for blocking issues from the UserPromptSubmit hook too. Each run is settled once. Agents outside the workflow, or with no type, are still not settled.

Commit: 51aa3e2a31c525532da97311fefb3b29a9a2bb19 on task-401 (base 9d825df8). 18 files changed, 847 insertions(+), 86 deletions(-). Committed under the recorded commit approval.

Run on this code (the uncommitted tree that became 51aa3e2a, committed unchanged):
- Type check clean.
- The affected test files pass: next-action-401 (23), 348, 348-hooks, 395 and rerecord-plan-359, 79 tests in all.
- parity.test.ts 44/44 after the host refresh:runtime.
- Prettier and ESLint are clean.
Full verification left to the landing (the tested run in the merge turn).

Steps: @backend (re-run after the hook fix, no change), manager review m003 on-track, cold review (guard-diff-check printed cold-review), @test (added 6 tests for the cold-review gaps), @reviewer and @scribe (one SKILL.md row, skill stamped 2.57): all success. handoff-issues --final: none.

Findings, non-blocking:
- WAIT names the earliest unreported run of the target's type, even one dispatched before the target was set.
- A later route from a planned step silently replaces an existing target.
- The several-reports-for-one-next case is tested through the prompt hooks only.

For the merge turn:
- plugin.json 0.16.156 collides with 406 on main; apply the version rule (patch bump past main's version) and rebuild the libs and mirrors.
- The commit changes host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json), so the merge needs the user's recorded answer.

Post-mortem: p010 (hooks not recorded in the first container, high), p011 (missing HANDOFF line), p012 (version collision while blocked), p013 (subagents saw manager messages in their reminders).

Suggested ticket changes: none.
