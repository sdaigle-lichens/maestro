# A project command tears down a task worktree's own resources before maestro removes it

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A project can set one command in the `landing` block of `.claude/maestro.json`, `worktree_teardown` (for example `"just _worktree-teardown {path}"`), that maestro runs every time it removes a task worktree, while the worktree and all its files still exist. The project uses it to delete what each worktree created outside git: a Docker Compose database and volume whose name comes from the worktree path, networks, caches, local services.

Order, in every removal: first the existing clean check (`git status --porcelain` empty, the check that gates 282's ignored-file deletion); then the teardown; then the ignored-file deletion; then `git worktree remove`. The teardown runs before the ignored files are deleted, because a teardown often needs them (a dot-env file, a compose override, a generated compose file). A worktree that fails the clean check is not torn down and is left as today. A removal that still fails after the teardown keeps its existing note (and host `!` command), and that note also says the teardown already ran.

Where: every place maestro removes a task worktree. There are two separate removal paths and both must run it: the shared landing cleanup helper in the task-status script (used by `merge`, by freeform worktrees and by `mark-merged`), and `finish-worker`'s own removal in the epic script (`removeTaskCheckout`, which does not use that helper and today has no clean check of its own; it gets the same clean check before the teardown). A worktree kept for a still-recorded worker (`keepFor`) is not torn down then; it is torn down when `finish-worker` finally removes it.

How it runs: on the host, in the project root, through a shell, the same way and with the same 10-minute timeout as the landing `regenerate` command (reuse that runner, no second one). `{path}` in the command is replaced by the worktree's absolute path, shell-quoted. The environment also carries `MAESTRO_WORKTREE_PATH`, `MAESTRO_TASK_BRANCH` and `MAESTRO_TASK_FILE` (empty for a freeform worktree). Inside a worker container (the existing container check) nothing is run: maestro prints the exact host command instead. `merge` already refuses to run in a container, so this concerns `mark-merged` and, if it can run there, `finish-worker`.

When it fails (non-zero exit, timeout, or it cannot start): the merge, `mark-merged` or `finish-worker` is never blocked or rolled back. Maestro prints one note naming the command, its exit status and the first line of its error output, saying the worktree's own resources may be left behind, and the exact host `!` command to rerun it with the path substituted and the three environment variables spelled out (no `cd`). It then still removes the worktree and the branch as before. An absent, empty or non-string setting means no teardown and output byte-identical to today. The setting is read by the one landing-settings reader in core, next to the other `landing` keys, and is tolerant like them (an unusable value is dropped, never an error).

Also fix branch deletion. (a) When the worktree removal fails, the branch is kept today with only the worktree note: the note also names the exact host `branch -d` command to run after removing the worktree, in both removal paths. (b) Read-only or locked `.git/config`: first reproduce `git branch -d task-NNN` against a `.git/config` that cannot be written, and record what real git does (assumed, unverified: git may delete the ref and only warn about the config section, exiting 0). If it exits non-zero with "could not lock config file" and the ref is gone, count the deletion as done and say the leftover `branch.task-NNN` config section is harmless; if the ref is still there, print the exact host `!` command that deletes it. If git exits 0, no change is needed for (b) and the done report says so. Any other branch-delete failure keeps today's note. In the epic script the branch delete must see git's error text: give `removeTaskCheckout` a git call that captures stderr (or the shared helper); the epic script's existing `gitRunner` stays as it is for its other callers.

No matching `worktree_setup` command is in scope.

This is code (core landing settings, the hand-written task-status and epic scripts, regenerated plugin libs and the `.claude/scripts` mirrors), tests, docs (the landing sub-concept of the task-queue skill, the config-model skill, the published land-the-task and maestro-manager skills where they describe landing settings or worktree clean-up) and a patch bump of the maestro plugin version.

## Acceptance criteria

- [ ] Tests show the landing-settings reader returns the teardown command for a string value and none for absent, empty or non-string values.
- [ ] A test with a real git repository and a real task worktree shows `merge` running the teardown command after the clean check and before the ignored-file deletion and the removal: the command can read a git-ignored file in the worktree, receives the absolute path through `{path}` and the three environment variables, and the worktree and branch are then removed.
- [ ] A test shows `mark-merged` running the teardown before its removal.
- [ ] A test shows `finish-worker` running the clean check and then the teardown before it removes a worker's worktree, and not tearing down a worktree that has changes.
- [ ] A test shows a worktree kept for a still-recorded worker is not torn down at `merge`, and is torn down by the later `finish-worker`.
- [ ] A test shows a failing teardown command (non-zero exit) does not block the merge: a note names the command and prints the exact host `!` rerun command with the path and environment variables substituted, and the worktree and branch are still removed.
- [ ] A test shows a worktree with changes is not torn down, and a removal that fails after the teardown keeps its note, which says the teardown already ran and names the host `branch -d` command.
- [ ] With no teardown setting, `merge`, `mark-merged` and `finish-worker` output is unchanged (an existing test or a new byte-comparison test).
- [ ] Inside a worker container (the existing container check), `mark-merged` (and `finish-worker` if it can run there) does not run the teardown and prints the exact host command.
- [ ] A test reproduces `git branch -d` against a `.git/config` that cannot be written, and the done report says what real git does; the code handles that case as described (deletion counted done with a note, or the host `!` command), or the report states no change was needed.
- [ ] The landing sub-concept of the task-queue skill, the config-model skill and the published land-the-task skill describe `worktree_teardown`; the maestro-manager skill is updated where it describes worktree clean-up.
- [ ] The maestro plugin's `plugin.json` patch version is bumped, the plugin libs are rebuilt, the `.claude/scripts` mirrors are refreshed (the user runs `pnpm refresh:runtime` when the sandbox blocks it), the parity test is green and the full `just verify` suite is green.

## Touched surfaces

- apps/maestro/src/core/landing.ts (LandingSettings, resolveLandingSettings) and its tests; apps/maestro/src/core/types.ts (landing type) if needed
- plugins/maestro/scripts/maestro-task-status.cjs (cleanUpTaskCheckout, branch delete, mark-merged) and its .claude/scripts mirror
- plugins/maestro/scripts/maestro-epic.cjs (removeTaskCheckout for finish-worker, branch delete) and its .claude/scripts mirror
- plugins/maestro/scripts/lib/*.cjs (generated) and their .claude/scripts mirrors
- .claude/skills/task-queue/sub-concepts/landing.md, apps/maestro/.claude/skills/maestro-config-model/SKILL.md, plugins/maestro/skills/land-the-task/SKILL.md, plugins/maestro/skills/maestro-manager/SKILL.md
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 218 and 222 (different functions in maestro-task-status.cjs): whoever merges second rebases and runs refresh:runtime
- every open plugin task (218, 222, 225, 239, 256, 275, 279, 283) shares plugin.json version, generated libs and mirrors: whoever merges later rebases, rebuilds the libs and re-bumps; no fixed merge order

## Blocked by

- `288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md`

## Manager direction

- 2026-12-11: task 288 makes a Docker worker's host merge run no project command, because a merge may run with no user present. The teardown is a project command run by that merge, so follow the rule 288 records in the landing doc for it, never the branch's own `maestro.json`.
- 2026-12-14 (worker-services n038): worker-services 287 (per-worker compose sidecars) has merged (7986d717) by the user's decision. It changes `finish-worker` in maestro-epic.cjs: it removes the worker's compose service project (with volumes) BEFORE the worktree step, and prunes service projects of unrecorded workers. Build on it and keep this order in `removeTaskCheckout`: service removal, then this task's teardown, then the worktree removal (or record a different order with a reason in the done report).
