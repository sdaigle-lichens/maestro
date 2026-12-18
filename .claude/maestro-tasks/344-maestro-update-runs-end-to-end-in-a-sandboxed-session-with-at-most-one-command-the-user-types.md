# maestro-update runs end to end in a sandboxed session with at most one command the user types

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Scope: the /maestro:maestro-update flow only (its SKILL.md steps, its references, and the scripts those steps run). Other flows (install, manager, landing) are out of scope.

In a sandboxed session after a plugin version bump, running /maestro:maestro-update made the user type a `!` command five times. Observed on this repo going from plugin 0.16.108 to 0.16.116:

1. **Every allow-list entry goes stale on each plugin bump.** Each `excludedCommands` entry names the versioned installed plugin path (`.../maestro/<version>/scripts/...`). Until the user runs the printed `maestro-sandbox-allow.cjs ... --apply`, the installer (step 2), the renderer (step 3) and `maestro-agent-forks.cjs update` (step 4) fail with EPERM. Step 1 only prints the apply command and carries on, so steps 2-4 are guaranteed to become `!` lines. The flow should get the user to apply the new entries first, in one `!` line, then run steps 2-4 itself. Keep the protections the versioned path gives (the excluded command must stay one a sandboxed command cannot rewrite).
2. **`maestro-agent-forks.cjs update <agent>` fails with EPERM** on `.claude/agents/<agent>.md` for the same reason. It worked inside the sandbox once the entries were applied.
3. **`maestro-report-reconcile.cjs list` and `apply` crash** with an uncaught `ERR_SQLITE_ERROR: unable to open database file` and a stack trace. The file is the machine-wide report defaults store under `~/.claude`, which the sandbox hides. Neither command has an `excludedCommands` entry, and the skill (step 4 and references/report-reconcile.md) gives no fallback. Make the step work in the sandbox. Whichever way: an allow-list entry, a clear one-line error that prints the exact `!` command (the protected installed copy, run from the project folder), or not opening the store when it isn't needed. Never a stack trace.
4. **`maestro-report-reconcile.cjs list` prints about 48 KB.** Each copy repeats the same content in `defaultText`, `diff` (line objects) and `diffText`. Claude Code saves output that large to a file under `~/.claude/projects/`, which sandboxed Bash cannot read, so the agent had to page through it with the Read tool. Make the default output small enough to stay inline: a summary per copy, with the full texts in a scratch file or behind a flag.
5. **`ENOENT: uv_cwd` when the `!` shell's folder had been deleted.** A `!` run of `maestro-agent-forks.cjs --project <absolute path> update scribe` failed this way: the shell was in a folder that no longer existed. A script given an absolute `--project` must not depend on the current folder. Apply the same rule to every script the maestro-update flow runs.
6. **No single command applies all approved report merges.** The user had to paste three long `apply ... --expect-hash <64 hex>` commands, one per report copy, and asked for a script. Give the flow one short command that applies every approved merge (for example a batch `apply` that reads a manifest of agent, file and hash). Reconcile step 4 must then need at most one `!` line, and none when the sandbox allows the step.

Expected end state: with sandbox on, after a plugin bump, the user types at most one `!` command for the whole update (the allow-list apply). After that, every other step runs in the session. Any step that still has to leave the sandbox prints one short, exact `!` line, never a crash.

Work spans: the maestro-update skill text and its references (published plugin docs), plugin scripts under `plugins/maestro/scripts/`, generated libs (edit `apps/maestro/src/core/plugin-entries/*.ts`, then regenerate; never hand-edit `scripts/lib/*.cjs`), the allow-list entries `maestro-sandbox-allow.cjs` prints, tests for each behaviour, a `plugins/maestro/.claude-plugin/plugin.json` patch version bump, and `pnpm refresh:runtime` so the `.claude/scripts/` mirrors stay in sync (a sandboxed agent hands the user `! pnpm refresh:runtime`).

Assumed, unverified: findings 1-3 and 5 were seen in one session on macOS. Whether they reproduce exactly on Linux is not checked.

## Acceptance criteria

- [ ] With sandbox on and the allow-list one plugin version behind, /maestro:maestro-update asks the user for exactly one `!` command (the allow-list apply) before it runs the installer, renderer and fork update. After it, those steps run inside the session with no EPERM.
- [ ] `maestro-report-reconcile.cjs list` and `apply` never end in an uncaught exception when the report defaults store is unreadable. They either succeed in the sandbox or print one line naming the exact `!` command to run, and the skill text says what to do with it.
- [ ] `maestro-report-reconcile.cjs list` default output stays under the size Claude Code keeps inline (about 30 KB) for three edited copies; the full default text and diff are still reachable for the merge step.
- [ ] Every script the maestro-update flow runs works when started with an absolute `--project` (or project argument) from a current folder that has been deleted; a test covers it.
- [ ] All approved report merges are applied by one short command, and the skill's reconcile step uses it.
- [ ] No `.claude/settings*`, `.claude/skills` or `.claude/scripts` path becomes writable by sandboxed commands.
- [ ] `plugins/maestro/.claude-plugin/plugin.json` version is bumped (patch), generated libs match their TypeScript sources, and the parity test (`test/core/parity.test.ts`) passes after `pnpm refresh:runtime`.

## Touched surfaces

- plugins/maestro/skills/maestro-update/SKILL.md
- plugins/maestro/skills/maestro-update/references/report-reconcile.md
- plugins/maestro/skills/maestro-update/references/forked-agents.md
- plugins/maestro/scripts/maestro-sandbox-allow.cjs
- plugins/maestro/scripts/maestro-report-reconcile.cjs
- plugins/maestro/scripts/maestro-agent-forks.cjs
- apps/maestro/src/core/plugin-entries/maestro-report-reconcile.ts
- plugins/maestro/scripts/lib/*.cjs (generated)
- .claude/scripts/ mirrors (pnpm refresh:runtime)
- plugins/maestro/.claude-plugin/plugin.json (version)

## Blocked by

None — can start immediately
