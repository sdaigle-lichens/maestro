# When the project opts in with GUARDRAILS_PNPM_STORE, the missing-dependencies notice tells the agent to install a worktree's pnpm dependencies itself, inside the sandbox

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The missing-dependencies notice always says installing is the user's step, and the orchestrator template says "Never install packages". The notice has one wording source, the worktree-deps core module, which is bundled into the generated session lib and used by the task-status script's `worktree`, `freeform-check`, `worker-worktree` and `done` paths. The guardrails opt-in (`GUARDRAILS_PNPM_STORE` in the settings env, from setup-claude-guardrails in claude-tools 0.11.7) now lets the agent run one exact command, sandboxed, in a linked worktree that has a `pnpm-lock.yaml` and no `node_modules`.

**New branch.** It applies when `GUARDRAILS_PNPM_STORE` is set and non-empty, the worktree's only lockfile is pnpm's, and `MAESTRO_WORKER_RUNTIME` is not `docker`. The notice still starts with `STOP:` and still forbids dispatching @test or @reviewer. It tells the agent to:

- run this command itself, once, alone in the call, with a 10-minute timeout: `XDG_RUNTIME_DIR=$TMPDIR ELECTRON_SKIP_BINARY_DOWNLOAD=1 pnpm --dir "<worktree>" install --frozen-lockfile --store-dir "$GUARDRAILS_PNPM_STORE" --config.side-effects-cache-readonly=true`. `$TMPDIR` and `$GUARDRAILS_PNPM_STORE` are printed literally so the agent's shell expands them. Every flag is kept, and the source comment gives the reason for side-effects-cache-readonly: without it pnpm caches Electron without its binary in the shared store, measured on Linux with pnpm 12.10.1;
- on exit 0, re-run the same Maestro command to confirm;
- on failure, not retry, and ask the user to run `! pnpm --dir "<worktree>" install`;
- treat a non-zero exit as not installed, even if the STOP is gone, unless the investigation below adopts a reliable completion marker.

Every other case keeps today's text exactly: the variable unset or empty; npm, yarn or bun; an unknown or ambiguous lockfile; a Docker worker; a host manager preparing a Docker worker.

Maestro's scripts never run the install themselves, and no install is added to `excludedCommands` or `permissions.allow`: several Maestro scripts run unsandboxed, so a postinstall script would escape the sandbox. Keep the `MAESTRO_WORKER_INSTALL_FOLLOWS` early return.

**Partial-install investigation.** Today the installed check counts a `node_modules` with any package entry as installed, so a sandboxed install that fails partway may pass. Find out whether pnpm leaves a reliable completion marker, for example `.modules.yaml` written only at the end. Precondition: a real failed install. Try it in a throwaway linked worktree of a small fixture repository with a pnpm lockfile, if the guardrails allow it there. Otherwise hand the user one `!` probe command, with a throwaway HOME and store under `/tmp/claude-<uid>/` and an install interrupted on purpose, and record its output. Never work around the guard. If neither is possible, take the fallback: no marker change, and the "non-zero exit means not installed" wording in the notice and in both skills. The done report says which path was taken.

If a marker is adopted, the stricter check applies only when the detected package manager is pnpm. npm, yarn and bun markers stay as they are, and so does a pnpm `node_modules` the Docker worker-modules mounts provide.

**Orchestrator template**, paragraph "A fresh worktree has no installed dependencies": follow the notice, whether it names a command to run or one to relay. Replace "Never install packages" with "never install in any way the notice does not name". Keep the ban on symlinking `node_modules`.

**Manager skill, step 4.0** (user decision on review finding F1, option b). For a host worker, when the `worker-worktree` notice names the sandboxed command, the manager runs it itself before launching the worker, but only where its own sandbox can write the task worktree, which is the sibling folder `<repo>-task-NNN`. Otherwise it relays the `!` command as today. The `worker-worktree` notice text states that precondition, so the notice and the skill never disagree. It is not assumed to hold in general: the done report asks the user for a host check that a sandboxed manager here can run the command on a prepared worktree.

Update the header comments (worktree-deps, and the `135` comment in task-status), and every doc that says installs are always the user's step, such as task-queue's task-claims concept doc.

The work includes code, tests, the generated lib rebuild, a plugin patch version bump, and docs.

## Acceptance criteria

- [ ] worktree-deps tests: with the variable set and a pnpm lockfile, the notice has the full sandboxed command and the `!` fallback; unset or empty gives today's text; set with npm, yarn, bun, unknown or ambiguous lockfiles gives today's text; set with `MAESTRO_WORKER_RUNTIME=docker` gives today's text; the existing tests clear both `GUARDRAILS_PNPM_STORE` and `MAESTRO_WORKER_RUNTIME`.
- [ ] The partial-install investigation's path (fixture linked worktree, the user's `!` probe, or fallback) and its result are recorded in the done report and the source comment; a test covers a partly installed pnpm `node_modules` per that result; if a marker is adopted, a test shows an npm `node_modules` with only package entries still counts as installed.
- [ ] Each of the five task-status call sites reads correctly with the new text (tested or shown in the report); the `worker-worktree` notice states the manager's write-scope precondition; the INSTALL_FOLLOWS early return is kept; no Maestro script runs an install and no install is added to `excludedCommands` or `permissions.allow`.
- [ ] The orchestrator template paragraph and the manager skill's step 4.0 are updated as described; no doc still says installs are always the user's step.
- [ ] The plugin's patch version is bumped and the libs are rebuilt. The done report hands the user `! pnpm refresh:runtime` and the parity test, asks for the manager host check, says consumer projects need `/maestro-update` to get the new scripts and orchestrator text, and does not claim the real home store or macOS work.
- [ ] The full verification is green at the landing.

## Touched surfaces

- apps/maestro/src/core/worktree-deps.ts
- generated plugins/maestro/scripts/lib/maestro-session.cjs and its .claude/scripts mirror
- plugins/maestro/scripts/maestro-task-status.cjs (`135` comment, notice call sites) and its mirror; `install-update-hygiene` 309 (running) also edits it: whoever merges second rebases
- plugins/maestro/templates/maestro/SKILL.md and the rendered .claude/skills/maestro/SKILL.md
- plugins/maestro/skills/maestro-manager/SKILL.md step 4.0 (310 and 304 also edit it)
- .claude/skills/task-queue
- apps/maestro/test/core/worktree-deps.test.ts
- plugins/maestro/.claude-plugin/plugin.json (patch)
- parallel OK with 310, merge order this task then 310, 310 rebases (same step 4.0 paragraph, worker-worktree path, libs, plugin.json); parallel OK with 304: whoever merges second rebases

## Blocked by

None — can start immediately
