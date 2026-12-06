# The manager closes a finished worker itself instead of failing in the sandbox

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Epic manager-worker-messaging. Today `maestro-epic.cjs finish-worker <slug> <name>` fails in the manager's sandbox with EPERM, because it deletes the worker's folder under `~/.cache/maestro/workers/<project>/<worker name>`, which the sandbox cannot write (seen 2026-12-05 for workers 245 and 246; the user had to run it with `!`, together with `maestro-worker-runtime.cjs prune`). Fix it two ways: (1) the project install and update (both implementations: the app's installRuntime and the plugin's maestro-install, like the existing `--herdr` sandbox entries) add that project's workers cache folder to the project's sandbox allowed writes, so the manager can close workers itself; (2) the manager skill, when finish-worker or prune still fails on a sandbox error (a project not re-installed since), hands the user the exact single `!` command covering finish-worker for every finished worker plus prune, instead of retrying. Code in the installer, the manager skill text, tests, generated libs and mirrors, and a plugin version bump.

## Acceptance criteria

- [ ] After an install or update, a manager session can run finish-worker and prune for a stopped worker without a sandbox error
- [ ] With the allowed write missing, the manager skill gives the user one `!` command covering every finished worker and the prune, without retrying first
- [ ] Both install implementations write the same entry (parity test green)
- [ ] Full suite green, plugin version bumped (patch)

## Touched surfaces

- apps/maestro/src/core install code (installRuntime) and plugins/maestro/scripts/maestro-install.js
- plugins/maestro/skills/maestro-manager/SKILL.md (shared with the channels-setting task and 247)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK, merge order: this task, then the channels-setting task, then 247; each later one rebases and bumps again

## Blocked by

None — can start immediately
