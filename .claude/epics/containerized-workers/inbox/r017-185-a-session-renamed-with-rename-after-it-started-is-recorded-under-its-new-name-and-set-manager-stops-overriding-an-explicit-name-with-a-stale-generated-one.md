# Report r017: 185-a-session-renamed-with-rename-after-it-started-is-recorded-under-its-new-name-and-set-manager-stops-overriding-an-explicit-name-with-a-stale-generated-one.md

- Task: 185-a-session-renamed-with-rename-after-it-started-is-recorded-under-its-new-name-and-set-manager-stops-overriding-an-explicit-name-with-a-stale-generated-one.md
- Written: 2026-11-28T20:54:28.121Z
- From session: containerized-workers-185

Merge note: task 185 verified; the user has approved the merge and this session runs it next.

## Outcome

- A session's own generated name no longer replaces a custom one.
- set-manager and create --manager: a typed name beats a stored generated name; a stored custom name still wins.
- The name hook finds the session record from a subfolder, another cwd or a linked worktree.
- maestro-manager skill: a renamed manager re-runs set-manager. Plugin 0.15.22, libs rebuilt, mirrors refreshed.

## Verified

Commit 8ce9946 on task-185. `just verify` green on the third run: 193 files, 3752 passed, 5 skipped.
The first two runs were red: 23 tests, then 1, with 5000ms timeouts under load. The last one (epics-cli.test.ts, watch (176), "does not announce an acknowledged report ...") passes alone in about 4.4s against the 5s limit.

## Findings

- The ticket's cause was wrong for the general case: the old code already recorded a differing title, and a live check showed an interactive /rename reaching session.json. The original report's cause is unproven.
- For task 190: the cwd lookup is sessionProjectDir in apps/maestro/src/core/session-name.ts.

## Unfixed edge cases

- set-manager with no name before any hook has carried the rename.
- A title set before a model-invoked Skill entrance with no later prompt.
- A SessionStart without a title re-emitting the old name (unverified it happens).
- A rename back to the session's own generated name; a fork carrying the parent's generated title counts as custom.
- CLIs run from a subfolder with CLAUDE_PROJECT_DIR unset find no stored name.
- Other hooks still arbitrate with projectOwnsHook(__filename, cwd) and keep the worktree limitation.
- Worktrees on older committed mirrors run the old hook until updated.
- A registration found only in settings that were not loaded could leave no hook copy running.

Snag list: add-worker by a generated-name session recorded under a typed name records its own name.

## Retry steps for the unchecked criterion

After the merge, in a manager session: /rename <name>, send one prompt, run `node .claude/scripts/maestro-epic.cjs set-manager <slug>`, confirm the new name is printed and in .claude/epics/<slug>/state.json.

## Post-mortem

- The ticket's stated cause contradicted the code and an existing test.
- The first implementation left both name-hook copies silent in a linked worktree; review caught it.
Run /maestro-post-mortem from the manager session.

## Suggested ticket changes

Raise the timeout of the slow CLI and git end-to-end tests that fail under parallel load.
