# Report r020: 304-the-manager-answers-a-blocked-verdict-that-a-worker-sends-as-a-report.md

- Task: 304-the-manager-answers-a-blocked-verdict-that-a-worker-sends-as-a-report.md
- Written: 2026-12-14T18:03:38.936Z
- From session: host-workers-304

Outcome: 304 is done. The maestro-manager skill has a new `## A worker's blocked report` rule, the Loop's done-report rule exempts a blocked report, and the plugin is bumped to 0.16.77 (patch).

Commit: 8171fa9fa8cd on task-304, rebased onto main 5fd6c65674d5.
Run on it: `pnpm verify` (verify_command), recorded with `tested --base 5fd6c656`: exit 0. full verification green on it.

Findings:
- The orchestrator's `blocked` wording from 225 is in plugins/maestro/templates/maestro/SKILL.md, not skills/maestro/; the rule matches it.
- @test added manager-blocked-report-304.test.ts. Round 1 caught that the containerized clause did not name the `[manager message]` marker; @backend fixed it in round 2.
- @scribe updated the maestro-architecture handoff-contract sub-concept.

Post-mortem: none recorded (clean session apart from one small test loop-back). Process notes: @backend twice ended without the @test channel payload, and @test's write of the defect-class ledger was denied. The orchestrator wrote both from the agents' messages, as the worktree note directs.

Suggested ticket changes: none. Merge-order note: 300, 234 and 235 touch plugin.json or the manager skill; whoever merges after 304 takes the next patch.
