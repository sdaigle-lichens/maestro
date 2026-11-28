# A project can land tasks by opening a pull request instead of merging, with land-the-task-with-pr

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Add a new skill to the maestro plugin, `land-the-task-with-pr`, selectable as the project's landing skill (the single-choice landing setting and dropdown from the previous task) in place of `land-the-task`. It does everything `land-the-task` does up to and including the epic report (fix the paths, commit on the task branch with the user's approval, rebase onto the default branch, version rule, regenerate, verify, report), reusing those steps rather than copying them where the skill format allows, then instead of merging:

1. Invokes a pull-request skill named by a project setting, default `git:create-pr` (from the separate `git` plugin, not part of Maestro). It passes the task branch and Maestro's default branch (what `origin/HEAD` points at) explicitly as the base, so the PR skill never picks its own base. The user is updating `create-pr` themselves so it accepts a base-branch argument and can be invoked by another skill; assumed, unverified at build time: check its current interface and frontmatter and say so in the report if either is missing. When the configured skill is not installed, the skill says which skill is missing and how to set another one, and stops without pushing.
2. The push and the PR creation are outward-facing: the user approves them in the session that asks (never a manager's approval record, even with manager approval on). In a containerized worker, which has no git credentials and does not push, the skill hands the user (or the manager, in an epic) the exact host command, as the merge does.
3. Records the landing result `pr-opened <url>` through the task-status command, and in an epic reports it to the manager.
4. Afterwards the user merges the PR whenever they want and tells the manager; the manager (after the user has pulled the default branch) runs `mark-merged`, which unblocks dependents. Document this in the manager skill. No listener for the PR merge is built.

The main checkout's task worktree and branch are kept until `mark-merged` (or removed by it), never deleted while the PR is open. Includes the new skill, the setting in the config schema and types and on the app's `/maestro` page, the manager skill and orchestrator template wording, tests (including messages in source code) for the recorded result and the missing-skill and missing-base cases, generated libs and `.claude/scripts` mirrors if code changes (the user runs `pnpm refresh:runtime`), and a plugin **minor** bump (new skill).

## Acceptance criteria

- [ ] land-the-task-with-pr is a selectable landing skill; choosing it replaces land-the-task
- [ ] It commits, rebases, regenerates, verifies and reports exactly as land-the-task does, then opens the PR through the configured PR skill with Maestro's default branch passed as the base
- [ ] A missing PR skill stops before any push and names the skill and the setting
- [ ] Push and PR creation always ask the user; in a container the exact host command is handed over instead
- [ ] The tracker records pr-opened <url>; dependents wait; after the user pulls, mark-merged unblocks them; the worktree and branch survive until then
- [ ] The manager skill documents the PR-merged hand-back; no PR-merge listener exists
- [ ] plugin.json minor-bumped, full suite green

## Touched surfaces

- plugins/maestro/skills/land-the-task-with-pr/ (new)
- plugins/maestro/skills/land-the-task/SKILL.md (shared steps), plugins/maestro/skills/maestro-manager/SKILL.md, plugins/maestro/templates/maestro/SKILL.md
- apps/maestro/src/core/config.ts, types.ts, routes/maestro.tsx (PR skill setting)
- plugins/maestro/.claude-plugin/plugin.json (version, shared); merges after the previous task

## Blocked by

- `192-landing-keeps-the-default-branch-clean-records-its-result-and-the-project-picks-exactly-one-landing-skill.md`
