# Task 189 direction brief (round 1)

## Goal
A containerized worker never overwrites the host's index or refs, and never merges from a stale view of main.

## Deviations
- Criterion 2 is not fully met: Maestro's merge and switch paths are refused in a container, but git commands an agent types still see stale state, and `worktree` and `report` still read refs.
- Criterion 3 is only partly enforced: index and HEAD are blocked by the mount; branch refs, `main` included, stay writable (convention only).
- Cause reproduced on Docker Desktop only (29.9.3); plain Engine untested; the layer causing it is unknown.
- The new code has not run in a real container, so criteria 4 and 5 are not verified end to end.

## Decisions
- User chose "host runs merge" if more than one fix is viable.
- Cause: a file the host replaces by rename (index, loose refs) stays stale in a running container.
- `.git` is mounted read-only; `objects`, `refs`, `logs`, `worktrees`, `lfs`, `rr-cache` are writable.
- `merge` and `switch-back` refuse in a container before any git and print the host command. The manager runs it only on the user's say-so or its own approved `merge` record for that exact commit.
- Container worktrees start from a host-provided base commit (`MAESTRO_WORKER_BASE`); done reports and approval checks use it and the task worktree HEAD.
- Rejected: read-only single-file mounts (they stop protecting after a host rename).

## Touches
- `apps/maestro/src/core/worker-runtime.ts`, `landing-guards.ts`, `plugin-entries/maestro-worker-runtime.ts`, `plugin-entries/maestro-epic.ts`
- `plugins/maestro/scripts/`: `maestro-task-status.cjs`, `maestro-epic.cjs`, `maestro-worker-runtime.cjs`, `maestro-human-review-gate.js`, generated libs
- Manager skill, `land-the-task`, `herdr.md`, orchestrator template
- Plugin 0.15.21; `.claude/` mirrors refreshed; `apps/maestro/test/core/worktree-write-guard.test.ts`

## Sibling impact
- Task 185 rebases after this one.
- Writes to the root of `.git` now fail in a container (`packed-refs`, `gc`, likely `branch -d`).
- Running workers keep the old mounts until restarted.
- The main checkout has uncommitted tracked changes outside task and epic folders (`.claude/maestro.json`, two `SKILL.md` files, `scribe-output/*`, `scribe.config.json`); the merge guard will refuse until they are handled, and this branch also changes `.claude/maestro.json`.
- Possible follow-up ticket: other rename-replaced host files (`status.json`, task files) are presumably stale in containers too.

## Questions
- Is convention-only protection of branch refs acceptable for criterion 3, or must the ticket be met by a mount that also blocks `main`?
- Is the gap in criterion 2 (agent-typed git sees stale state) acceptable?
