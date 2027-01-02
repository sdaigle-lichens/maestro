# 437 manager review, round 1 (direction)

## Goal
A Docker worker runs `pnpm refresh:runtime` in its own task worktree. Settings are skipped through an explicit installer option. The host is needed only when the tracked settings.json would change.

## Deviations
- Installer option: a new `--skip-settings` flag in maestro-install.js. Without the flag, behaviour is unchanged.
- When tracked settings.json would change, the run exits 2 with the host command (the ticket says "non-zero").
- The refusal of a maestro.json with conflict markers also applies in host mode, not only in container mode.
- A difference only in the order of keys in settings.json counts as a change, so it asks for the host.
- The Docker text in `maestro-check-runtime.cjs` is unchanged: it is about `/maestro-update` of an installed project, not this repo's refresh.
- Published text also changed: `plugins/maestro/skills/maestro-install/references/installer-writes.md` documents the new flag. The version bump is still a patch, to 0.16.197.

## Decisions
- First step: ran `pnpm refresh:runtime` once on the unchanged branch. It was not refused. It ended with EBUSY renaming the temp file over .claude/settings.local.json and exit 1 (the ticket's case 2). `git status --short` was clean afterwards.
- Live check on the real change: run 1 exited 0 with "no host run needed", run 2 exited 0 and changed nothing, parity.test.ts passed 44/44.
- `refreshRuntimeWords` was deleted with its test and its two plugin-entry re-exports (no caller).
- The merge-trust-288 gate is untouched.

## Touches
scripts/refresh-runtime.mjs; plugins/maestro/scripts/maestro-install.js; maestro-task-status.cjs, message only (guarded; plugin copy and .claude mirror); runtime-instructions.ts; worker-runtime.ts (guarded); plugin-entries maestro-epic.ts and maestro-worker-runtime.ts; land-the-task SKILL.md, containerized-worker.md, branch-conflicts.md; maestro-manager merging.md; installer-writes.md; skills task-queue, updating-maestro, maestro-architecture; rule plugin-publishing.md; plugin-libs-parity (SKILL.md and 2 sub-concepts); fast-test-suite; reports/backend.md; generated libs and mirrors; plugin.json; .claude/maestro.json and agent-forks.json (stamped by the refresh); worker-runtime.test.ts.
- Not changed although listed in the ticket: `host-merge-turn.md` and the installing-maestro skill (to be checked at review).

## Sibling impact
463/464: whoever merges later rebuilds the generated files and sets the next version. 462 (not started) overlaps on maestro-epic, task-queue and maestro-architecture.

## Questions
- Is exit 2 plus a host request on a key-order-only difference acceptable?
- Is a patch bump right when the installer gains a documented flag?
- Tests: 5 affected tests still fail and are listed for @test; the comparison tests the acceptance criteria ask for are the test step's work. The full suite is left to the landing.
