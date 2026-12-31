# 452 — manager review (round 1)

## Goal
Make the landing and manager instructions give one path each for the refresh, the reviews, the version bump and Docker merges, so the user can run every worker from the manager session (items 1–10 of the task file).

## Deviations
- Also edited `to-maestro-tasks/SKILL.md` (who bumps the version). It was not in the task's file list, but it has to match the new bump rule.
- No file splits. `worker-runtime.ts` (3,212 lines) and `maestro-task-status.cjs` (5,514 lines) got text-only changes, so splitting them was not worth it here.

## Decisions
- **Approvals and stops changed:**
  - Under manager_approval, outside the merge turn, land-the-task now runs `approval-request` directly instead of `approval-check` first.
  - A version-only commit in the merge turn now needs a new `approval-request --stop commit`. The gate code is unchanged, and test 410 shows the gate refuses that commit under the turn's own approval.
  - The `approval-escalate` examples now show the pinned form.
  - A containerized worker's human review follows the approval stop, so it reaches the manager session when an approval setting was recorded at launch.
- No approval, check or guard logic changed. Only the text of `mergeTurnSteps` changed.
- Plugin version bumped to 0.16.191.

## Touches
- Code text: `runtime-instructions.ts`, `stop-instructions.ts` (CONTAINER_REQUEST), `worker-runtime.ts` messages, `merge-turn-gate.ts` (mergeTurnSteps text; guarded), `maestro-task-status.cjs` (conflict message; guarded), `maestro-epic-channel.cjs` (LAUNCH_COMMAND now uses `--resume`).
- Skills: maestro-manager (SKILL.md and references, plus a new reference for a worker's question), land-the-task (SKILL.md, now at 11,998 of 12,000 characters, and references), to-maestro-tasks.
- This repo's rules and skills, the rebuilt libs, and the tests: merge-turn 297 and 410, plus the wording tests.

## Sibling impact
- Shares the generated libs, the version, and the workers-and-landing and maestro-architecture skills with the session-file task and with 448, 449 and 450. Whichever task lands second merges the other and rebuilds the generated files.

## Questions
- Three parity and worktree-merge tests fail until the host runs `pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-452 refresh:runtime`. They fail only because the `.claude/scripts` copies are out of date. Who runs that refresh, and when? The task says once, before the review.
- A cold review is due because guarded files changed.
