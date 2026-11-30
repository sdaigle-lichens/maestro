# Manager review brief, task 196

## Goal

Three fixes: (1) `worktree` starts from `origin/task-NNN` when no local `task-NNN` exists; (2) a manager verdict recorded after a fallback human review replaces the pending review, said in every fallback text, with the deciding id noted in the brief; (3) a worker's side file (`NNN-verify-timings.md`) never becomes a task.

## Deviations

- Missing remote-tracking ref: the worktree is still created from the default branch (today's base), with the exact `! git fetch origin task-NNN` printed, instead of refusing. Chosen so a task with no remote is never blocked.
- Side files: a number shared by several files is a task only for the file with `## Acceptance criteria`; a side file whose number no task uses still counts as a task (not closed).
- `.claude/maestro.json` changed in the worktree (a result of `refresh:runtime`, not hand-edited).

## Decisions

- Side-file rule `withoutSideFiles` is identical in `tasks.ts` and `maestro-tasks.cjs`; the orchestrator template also tells workers to write side files under `.claude/maestro-tasks/notes/`.
- Late-verdict wording is one shared `LATE_VERDICT_NOTE`, used by the gate denial and both `reviewDeliveryWords` fallback lines.
- A sandbox-blocked `git worktree add` prints `SANDBOX-BLOCKED` plus the exact `!` command and never retries; the session pointer is not written in that case.
- Plugin version 0.15.26 -> 0.15.27 (single patch bump).

## Touches

- `apps/maestro/src/core/`: `human-review-gate.ts`, `epics.ts`, `tasks.ts`
- `plugins/maestro/scripts/maestro-task-status.cjs`, `scripts/lib/maestro-tasks.cjs` (hand-written twin), generated libs `maestro-epic.cjs`, `maestro-session.cjs`
- `plugins/maestro/templates/maestro/SKILL.md`, `plugins/maestro/skills/maestro-manager/SKILL.md`, `plugin.json`
- Refreshed mirrors under `.claude/scripts/`, the rendered `.claude/skills/maestro/SKILL.md`
- New tests: `worktree-pushed-branch-196`, `late-verdict-note-196`, `side-file-not-a-task-196`

## Sibling impact

- Task 197 shares `plugin.json`, the generated libs and the mirrors: whichever lands second rebases, runs `pnpm refresh:runtime` and takes the next patch version.
- Task 193 overlaps on the template and manager skill.

## Questions

- Should a missing remote-tracking ref refuse instead of falling back to the default base?
- Should a side file with an unused task number also be ignored?
