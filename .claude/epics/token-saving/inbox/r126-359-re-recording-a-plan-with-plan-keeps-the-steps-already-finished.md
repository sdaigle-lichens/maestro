# Report r126: 359-re-recording-a-plan-with-plan-keeps-the-steps-already-finished.md

- Task: 359-re-recording-a-plan-with-plan-keeps-the-steps-already-finished.md
- Written: 2026-12-19T00:30:45.054Z
- From session: token-saving-359

Outcome: 359 done and committed on task-359 at f2a7be70f383910f214340aeb18ee7b512de5a40 (commit approved by the user's recorded answer, r125). Ready for its merge turn.

Change: `maestro-task-status.cjs plan` re-recording now carries each matching step's status (rerecordPlan in plan.ts): labels matched in order, repeated labels copy for copy, ambiguous/new labels pending, removed labels dropped; a finished review stop reopens when a new, ambiguous or moved unfinished step now runs before it; loop-back count kept; plan-step pending and the mark-task-done refusal unchanged. Tests: apps/maestro/test/core/rerecord-plan-359.test.ts (19). Template sentence, developer skills (maestro-architecture v2.40, task-queue v5.28), plugin 0.16.125, libs and mirrors refreshed on the host.

Verified on f2a7be70's tree (before commit, after the host refresh:runtime): parity.test.ts, rerecord-plan-359, plan-357-forward-review, next-action-348, next-action-348-hooks, plan-reviewer-157, run-script: 7 files, 170 tests passed; typecheck, lint and Prettier check passed. full verification left to the landing.

Path: @backend → manager review (on-track, m020) → @reviewer-cold (guard-diff-check printed cold-review; SUCCESS) → @test → @reviewer → @scribe (PARTIAL: template wording) → @backend wording fix → @reviewer re-review (SUCCESS) → @scribe. @reviewer-cold and @test were marked skipped for the wording-only round.

Version rule for the merge turn: every change under plugins/maestro/ bumps plugins/maestro/.claude-plugin/plugin.json (patch). Branch has 0.16.125 over base 0.16.124; if the default branch moved its version (e.g. the "A" task), re-bump above it and rerun refresh:runtime as the ticket says.

Host-run files changed (merge needs the user's recorded answer for that commit): .claude/scripts/lib/maestro-session.cjs, .claude/scripts/maestro-task-status.cjs, .claude/skills/maestro/SKILL.md, .claude/skills/maestro-architecture/SKILL.md, .claude/skills/task-queue/SKILL.md, .claude/maestro.json (runtimeVersion stamp only).

Findings:
- In this container the code-graph plugin's script (/home/worker/.claude/plugins/marketplaces/code-graph/plugins/code-graph/scripts/code-graph.cjs) is missing, so load-concept-skills failed; the design check was decided from the code (SKIP).
- The installed runtime still had p038: adding @reviewer-cold with `plan` reset the plan, so @backend and manager review were re-marked done by hand (fixed by this task once merged and refreshed).
- Reviewer's skill-gap note on maestro-review-checklist (item 2 under a channel-only write guard) left in the scribe channel, not acted on.

Post-mortem: clean session; nothing recorded.
Suggested ticket changes: none.
