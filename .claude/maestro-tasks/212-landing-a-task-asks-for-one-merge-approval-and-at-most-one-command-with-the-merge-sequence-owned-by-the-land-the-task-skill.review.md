# Manager review brief — task 212

## Goal
One merge approval and at most one `!` command per landing; the merge sequence lives in the land-the-task skill, the script keeps small guarded primitives.

## Deviations
- Container-rebase check: a containerized worker CAN rebase its own branch, but no skill asks it to; the host rebases (task 288 adds the one exception). Probed live without new commits (landing gate blocks committing in this session). Notes: .claude/maestro-tasks/notes/212-container-rebase-check.md.
- The landing record is committed as `chore: record landing of <task>`; it now sits above the merge commit, so existing tests pinning the HEAD layout were updated.
- `finish-worker` commits state.json only when the main checkout is on the default branch.
- SANDBOX-BLOCKED cleanup removes only stray copies byte-identical to the branch's files.

## Decisions
- New read-only `merge-plan <task>` (READY/NEEDS, classified changes, exact quoted commands, behind/clean/conflict via git merge-tree) in a new core module landing-plan.ts.
- `merge` keeps all guards; its refusal now points to merge-plan.
- Review briefs count as bookkeeping; separate local bookkeeping commits for merge, mark-merged, finish-worker.
- merge prints test counts + VERIFY line; the full log goes to a named file.
- Skill text: land-the-task step 9 owns the sequence; maestro-manager's host merge follows it; neither asks a containerized worker to rebase or bump.

## Touches
apps/maestro/src/core: landing-guards.ts, landing.ts, landing-plan.ts (new), verify-command.ts, plugin-entries/maestro-epic.ts and maestro-session.ts; generated plugin libs; plugins/maestro/scripts/maestro-task-status.cjs and maestro-epic.cjs; skills land-the-task and maestro-manager; task-queue landing sub-concept; plugin.json 0.16.53; tests landing-212.test.ts (22 real-git) plus updated landing/merge tests.

## Sibling impact
Version, libs and mirrors overlap every open plugin task (288 builds on the container-rebase result). Host must run pnpm refresh:runtime for mirrors; 3 parity failures until then.

## Questions
None blocking.
