# The sandboxed pnpm install that the missing-dependencies notice prints works on the macOS host, or its cause is named and the manager is told what to do instead

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

On the macOS host (pnpm 12.10.1 from the root package.json's packageManager, node v25.8.2 at /opt/homebrew/bin/node), the exact command the host-worker prepare notice prints when GUARDRAILS_PNPM_STORE is set (task 311, sandboxedPnpmInstallCommand) has failed three times when run sandboxed by the epic manager, the last time after a session restart, with ERR_PNPM_INVALID_NODE_VERSION: 'The nodeVersion setting is "24.12.0\nv25.8.2", which is not exact semver version'. The plain unsandboxed `pnpm --dir <worktree> install` the user ran worked, so the manager hands the user a `!` install for every host worker (containerized-workers post-mortem items p041 and p043). Task 311 measured the command on Linux only.

Investigate first: reproduce the failure sandboxed and find where each of the two version strings comes from. Reproduce it in a small fixture repository with `packageManager: pnpm@12.10.1`, a pnpm lockfile and a linked worktree with no node_modules, all under $TMPDIR, as task 311 did on Linux. The worker's own task worktree is already installed, and creating a sibling worktree of this repository may be outside its sandbox. Already ruled out by the manager, in sandboxed calls but not inside the same call as the failing install: a second node on PATH, node_version environment variables, any .npmrc (project, parent folder, home), .nvmrc, .node-version and .tool-versions, 24.12.0 in package.json, pnpm-workspace.yaml or the settings files, and `pnpm config get node-version` (undefined). Suspects: a runtime bundled with or self-switched by pnpm through packageManager, a cache or state file the sandbox can read but not rewrite, an environment value present only in the sandbox.

Then fix it where it belongs. In this repository that means the notice text, command or manager guidance in the plugin. Outside it, it is a one-time step on the user's machine, a claude-tools guardrails issue, or a pnpm bug reported upstream with its workaround. The exact command is spelled out in three places: the notice (worktree-deps.ts), the claude-tools guard hook (.claude/hooks/guardrails.mjs, WORKTREE_INSTALL) and the guardrails rule (.claude/rules/guardrails.md). Whether the guard allows a command is checked against guardrails.mjs. Any change to the command is made upstream in claude-tools first and reaches this repository only by re-running setup-claude-guardrails, never by a hand edit to the hook or the rule. If the cause cannot be fixed, the notice names the cause so a manager on such a host knows the `!` install is expected. Today's fallback (a non-zero exit means not installed, hand the user `! pnpm --dir <worktree> install`) may stay, but only once the cause is documented. Never route around the guard: a probe the guard denies becomes one `!` command handed to the user. Probes follow the throwaway-HOME rule, except the exact notice command, which the guard allows and managers already run with the real HOME. Because the cause may live under the real home, real-home pnpm files are read read-only, and a pass under a throwaway HOME alone is not conclusive. This needs a host worker: a Docker worker cannot reproduce it. If the plugin changes, that means a plugin.json patch bump, the generated libs rebuilt from their TypeScript sources, and the mirrors refreshed with `pnpm refresh:runtime` (a host step the user runs).

## Acceptance criteria

- [ ] The done report names the source of each of the two version strings, with the commands and output that show it. 'Unknown' is allowed only with every probe and its result listed.
- [ ] In the $TMPDIR fixture on the macOS host, the notice's command (or its upstream replacement) exits 0 sandboxed in a fresh linked worktree. Or the report shows why it cannot, and the notice names the cause.
- [ ] The done report lists one host check for the manager: run the notice's command at its next host-worker prepare and report the exit code.
- [ ] If the printed command changes, guardrails.mjs is shown to allow it (after setup-claude-guardrails is re-run, never a hand edit), and the worktree-deps and worker-worktree-311 tests cover the new text.
- [ ] The cause is recorded in worktree-deps.ts's header comment beside the 311 note, and the report says how p041 and p043 should be decided.
- [ ] No probe other than the exact notice command writes the user's real HOME state.
- [ ] If the plugin changed: parity green (pnpm --filter maestro exec vitest run test/core/parity.test.ts) after `pnpm refresh:runtime`, and full verification green at the landing.

## Touched surfaces

- apps/maestro/src/core/worktree-deps.ts
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors (via pnpm refresh:runtime)
- apps/maestro/test/core/worktree-deps.test.ts, apps/maestro/test/core/worker-worktree-311.test.ts
- possibly plugins/maestro/skills/maestro-manager/SKILL.md (step 4.0) and plugins/maestro/templates/maestro/SKILL.md
- plugins/maestro/.claude-plugin/plugin.json (version, only if the plugin changes)
- .claude/hooks/guardrails.mjs and .claude/rules/guardrails.md: read only here; changed upstream in claude-tools
- parallel OK with 319, 321, 322: whoever merges later takes main in through its merge turn and re-bumps the version

## Blocked by

None — can start immediately
