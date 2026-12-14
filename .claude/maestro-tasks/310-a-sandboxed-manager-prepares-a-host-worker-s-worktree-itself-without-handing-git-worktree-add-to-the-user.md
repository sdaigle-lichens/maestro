# A sandboxed manager prepares a host worker's worktree itself, without handing git worktree add to the user

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The epic manager's `ready` prints `node .claude/scripts/maestro-task-status.cjs worker-worktree '<task.md>'` as a host worker's prepare step, but that command is not among the plugin's sandbox exclusions (the list has `worktree *`, `freeform-check *` and `merge *`). In a sandboxed manager it therefore hits the read-only `.git/worktrees` and prints the SANDBOX-BLOCKED `!` fallback, so the user has to run `git worktree add` by hand.

Add exactly `node .claude/scripts/maestro-task-status.cjs worker-worktree *` to the plugin's exclusion list, with a `why`. Never exclude `git worktree add`, and never use a broader pattern.

Because the command then runs unsandboxed, make it safe on an existing worktree whose contents a worker may have changed:

- **Symlinks.** Every write, removal or replacement the prepare path makes inside the worktree must refuse to follow a symlink, at the file or at any parent folder, out of the worktree. On a refusal it names the path, reports the worktree NOT ready, and leaves the symlink's target unchanged. This covers the project config copy, the ignored-task provisioning, the worktree-include provisioning (copies, the removal of a copy git would show as untracked, the re-pointing of links), the commit-grant write to the worktree's local settings, and every folder created for them. Some of this code is in the hand-written task-status script, some in the worktree-footprint code bundled into the generated session lib. The extra-folders provisioning that runs only on a just-created worktree is covered too, or the task records why it is not.
- **Links 222 left in place stay accepted.** A link the prepare step itself left in the worktree, including a copied main-checkout link that points outside the repository, is fine as long as a re-run does not write through it, so the normal `!`-then-re-run path is never reported NOT ready.
- **The grant's git paths.** The worktree's git folder and the shared folder written into the commit grant come from the main checkout (its worktree list, or `<main>/.git/worktrees/<name>`), never from the worktree's `.git` file or a `rev-parse` run inside the worktree, the same way the advance-branch helper (218) resolves them. A worktree whose `.git` points anywhere else is refused.
- **No code from the worktree.** Every git call made inside the worktree runs with hooks and fsmonitor off and an explicit git folder. `git worktree add` running the main checkout's own hooks is out of scope; say so in the docs.
- **No dependency install.** Installs stay a separate, sandboxed step, and `worker-worktree` never runs one.
- **Docker keeps working.** The Docker launcher also runs `worker-worktree` inside its container, and that path must keep working.

The SANDBOX-BLOCKED message's re-run command is built today with a `CLAUDE_PROJECT_DIR=` prefix and an absolute script path, which cannot match the exclusion. It must print the same relative form `ready` prints, in the message text as well.

This task starts from a main that already has 309 (install-update-hygiene). 309's check for a user settings file the sandbox hides stays as it is: it still applies to every sandboxed run, meaning a project without the new exclusion, or a prepare command not run alone in its call.

The manager skill's step 4.0 must say to run the prepare command exactly as printed, alone in the call (no cd, pipe, redirection or second command), or it stays sandboxed. It keeps the `!` fallback for projects without the exclusion and names `/maestro-update` as the lasting fix.

Update every doc that lists the exclusions: the install skill's sandbox reference, the orchestrator template if it lists them, and the concept skills (task-queue's epics and task-claims, maestro-architecture's session-state). The docs say openly that a relative `node .claude/scripts/...` exclusion runs whatever file is at that path in the caller's folder, as `worktree *` and `merge *` already do, and that 289 (containerized-workers) closes this gap for all of them.

The work includes code, tests, the rebuild of the generated plugin libs, a plugin patch version bump, and docs.

## Acceptance criteria

- [ ] The exclusion list has exactly the new `worker-worktree *` entry with a `why`; install adds it, uninstall removes it, and it is not duplicated when the user already added it by hand (sandbox-allow-script test).
- [ ] A test shows the command `ready` prints for a host worker's prepare step matches the new exclusion pattern under the plugin's documented matching rule.
- [ ] On an existing worktree, a symlinked `.claude` folder, `.claude/settings.local.json`, or copied file that points outside the worktree is refused with the path named and the worktree reported NOT ready, and the symlink's target is unchanged; this is tested for each write helper and for at least one removal/replacement path.
- [ ] A link the prepare step itself placed earlier (including a copied main-checkout link pointing outside the repository) that a re-run does not write through is still accepted: re-running prepare on a normally prepared worktree reports it ready.
- [ ] The commit grant's git paths come from the main checkout; a test with a re-pointed `<worktree>/.git` makes prepare refuse and write no grant.
- [ ] Every git call on the prepare path inside the worktree runs with hooks and fsmonitor off and an explicit git folder; a test with a planted `core.fsmonitor` or `core.hooksPath` in the worktree's config shows nothing runs.
- [ ] The SANDBOX-BLOCKED message prints the re-run command in the relative form `ready` prints, and the existing SANDBOX-BLOCKED fallback test still passes.
- [ ] 309's hidden-user-settings check is unchanged and its tests stay green.
- [ ] `worker-worktree` never runs a dependency install, and the Docker launcher's worker-worktree tests stay green.
- [ ] The manager skill's step 4.0, the install skill's sandbox reference and the affected concept skills say the above, including the relative-path caveat and 289.
- [ ] The plugin's patch version is bumped and the libs are rebuilt. The done report tells the user to run `! pnpm refresh:runtime` in this repo and `/maestro-update` (with its `!` sandbox step) in existing projects. It also records the user's host check: after `/maestro-update`, a sandboxed manager runs the printed prepare command alone in the call and records whether it succeeded or got SANDBOX-BLOCKED, or says the check was not run.
- [ ] The full verification is green at the landing.

## Touched surfaces

- plugins/maestro/scripts/maestro-sandbox-allow.cjs (309 also edits it; this task merges after 309)
- plugins/maestro/scripts/maestro-task-status.cjs (prepare path, worktreeGrantFor/writeWorktreeGrant, SANDBOX-BLOCKED message) and its .claude/scripts mirror
- apps/maestro/src/core/worktree-footprint.ts and generated plugins/maestro/scripts/lib/maestro-session.cjs plus its mirror
- apps/maestro/test/core (sandbox-allow-script, worker-worktree-*, epics-cli)
- plugins/maestro/skills/maestro-manager/SKILL.md step 4.0 (304 also edits this skill: parallel OK, whoever merges second rebases)
- plugins/maestro/skills/maestro-install/references/sandbox.md
- plugins/maestro/templates/maestro/SKILL.md (only if it lists the exclusions)
- .claude/skills/task-queue, .claude/skills/maestro-architecture
- plugins/maestro/.claude-plugin/plugin.json (patch; shared with 234, 300 and 304 and every open plugin task: whoever merges second rebases and takes the next patch)

## Blocked by

- `309-every-sandboxed-read-of-the-user-settings-files-is-either-checked-or-reported-as-unconfirmed-and-maestro-s-sandbox-setup-offers-read-access-to-them.md`
