# The manager closes a finished worker itself instead of failing in the sandbox

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Epic manager-worker-messaging. Today `maestro-epic.cjs finish-worker <slug> <name>` fails in the manager's sandbox with EPERM, because it deletes the worker's folder under `~/.cache/maestro/workers/<project>/<worker name>`, which the sandbox cannot write (seen 2026-12-05 for workers 245 and 246; the user had to run it with `!`, together with `maestro-worker-runtime.cjs prune`). Fix it two ways: (1) the project install and update (both implementations: the app's installRuntime and the plugin's maestro-install, like the existing `--herdr` sandbox entries) add that project's workers cache folder to the project's sandbox allowed writes, so the manager can close workers itself; (2) the manager skill, when finish-worker or prune still fails on a sandbox error (a project not re-installed since), hands the user the exact single `!` command covering finish-worker for every finished worker plus prune, instead of retrying. (3) The same holds for removing the worker's task worktree: on 2026-12-05 the host merge of 245 could not remove `../maestro-task-245` because the sandbox makes `.git/worktrees` read-only, and the user had to run `git worktree remove` with `!`. Find which step removes it (the merge, finish-worker or prune) and make that removal work from the manager session where it safely can. Where it cannot, fold the exact `git worktree remove` into the single `!` command of (2). Code in the installer, the manager skill text, tests, generated libs and mirrors, and a plugin version bump.

## Acceptance criteria

- [ ] After an install or update, a manager session can run finish-worker and prune for a stopped worker without a sandbox error
- [ ] With the allowed write missing, the manager skill gives the user one `!` command covering every finished worker and the prune, without retrying first
- [ ] A finished worker's task worktree is removed from the manager session, or its removal is part of that single `!` command
- [ ] Both install implementations write the same entry (parity test green)
- [ ] Full suite green, plugin version bumped (patch)

## Manager direction

- 2026-12-06, review m003 (on-track): include the two gaps the brief left out. A permission the install adds must be listed in what the install reports as added (`permissionsAdded`) and taken away by the uninstall, like the other entries the installer writes. Otherwise an uninstalled project keeps a write permission nobody can see. Both installers alike.

## Touched surfaces

- apps/maestro/src/core install code (installRuntime) and plugins/maestro/scripts/maestro-install.js
- plugins/maestro/skills/maestro-manager/SKILL.md (shared with the channels-setting task and 247)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK, merge order: this task, then the channels-setting task, then 247; each later one rebases and bumps again

## Blocked by

None — can start immediately

## Post-Mortem

- **Problem:** @backend ended its first two turns without a HANDOFF line and without the route payload; the orchestrator had to resume it twice and write the channel file itself.
  **Fix:** none
- **Problem:** @backend left a stale "Never run it yourself" line in the manager skill's prune step; @test caught it and cost a loop-back.
  **Fix:** none
- **Problem:** @test ended one round with "HANDOFF: pass" (no such label), needing a resume for "HANDOFF: success", and wrote its payload to a wrong receiver slot.
  **Fix:** none
- **Problem:** the first @backend pass could not run any tests (macOS node_modules in its container), so the full suite stayed unverified until the @test step.
  **Fix:** none
- **Problem:** the manager's direction (permissionsAdded and uninstall) arrived after the first @backend pass and the published install docs needed a second @backend loop, so @test, @reviewer and @scribe ran twice.
  **Fix:** none
