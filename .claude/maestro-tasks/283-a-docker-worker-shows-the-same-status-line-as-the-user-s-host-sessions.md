# A Docker worker shows the same status line as the user's host sessions

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A Docker worker never sees the user's own Claude settings: the image's user settings carry only the enabled plugins, so a status line set at user scope on the host (here an inline shell command that uses jq) is missing in every Docker worker. At each launch, the launcher carries the host's user-scope `statusLine` object as it is (type, command and any other keys) into the worker session, through the launch-time settings the container already receives, so editing it takes effect at the next launch with no image rebuild. It is added only when neither of the project's settings files the container gets (`.claude/settings.json` and `.claude/settings.local.json`) sets a `statusLine`, so Claude Code's precedence (project over user) still holds. The host user settings are read in the core runtime code with the home folder passed in (testable like the image spec's home), and the hand-written launcher script only passes the result on and prints the notice below. No other user setting, no file from the user's home and no credential is carried. jq is added to the worker image's base packages, together with a bump of the image layout counter so existing images get a new tag and are rebuilt once (the hardcoded base package list is not part of the tag inputs). A status line command that names a file under the host home is still carried, and the launcher prints one line saying that file is not available in the container (copying or mounting such a script is out of scope). Includes code, tests, the plugin version bump, regenerated libs, the host `refresh:runtime` hand-off and the maestro-architecture docs on what a Docker worker gets from the host.

## Acceptance criteria

- [ ] With a user-scope statusLine on the host and none in either project settings file, the launch-time settings a Docker worker gets contain that exact statusLine object (tests)
- [ ] With no user-scope statusLine, the launch-time settings are byte-identical to today's (tests; the existing 184/186/217 settings tests still pass)
- [ ] A project-scope statusLine is never overridden: with one set in `.claude/settings.json`, or only in `.claude/settings.local.json`, the launch carries none from the user (tests for both files)
- [ ] Nothing else from the user's settings appears in the container (tests)
- [ ] The Dockerfile contains jq and the image tag inputs differ from the previous layout (layout counter bumped) (tests)
- [ ] A statusLine command naming a path under the host home prints one launcher line naming that path as unavailable in the container; the launch still goes ahead (tests)
- [ ] Live check owed to the user, listed in the done report: after the image rebuild, a newly launched Docker worker shows the same status line as a host session in its herdr pane
- [ ] The plugin patch version is bumped, libs regenerated and mirrors refreshed (parity test green), and the full suite is green

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (containerSettingsOverride / workerRunArgs / RunArgsInput, dockerfileFor base apt list, imageTagInputs layout)
- apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts and the generated plugins/maestro/scripts/lib bundle
- plugins/maestro/scripts/maestro-worker-runtime.cjs (hand-written launcher) and its .claude/scripts mirror (refresh:runtime on the host)
- apps/maestro/test/core worker-runtime tests
- .claude/skills/maestro-architecture (what a Docker worker gets from the host)
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 279 (worker-runtime.ts gatherImageSpec / image tag, plugin.json) and 256 (worker-runtime.ts, maestro-worker-runtime.cjs, plugin.json): merge order 279, then this; whichever merges second rebases, runs refresh:runtime and re-bumps

## Blocked by

None — can start immediately

## Manager direction

**2026-12-14, from worker-services (n037).** worker-services task 285 (opt-in temporary credentials for Docker workers: `worker_env_file`, `worker_credentials`) has merged (8bbebdca), and 287 (compose sidecars) after it. 285 changed the same surfaces (worker-runtime.ts workerRunArgs and managed settings, the image tag, the config model and `/maestro` page, the launcher, plugin.json, libs and mirrors). Bring in main before you build on those. Do NOT write a passage saying a Docker worker carries no credential from the host: 285's opt-in rule ("Secrets in a worker" in `plugins/maestro/skills/maestro-install/references/herdr.md`) is now the truth; keep any status-line wording consistent with it.
