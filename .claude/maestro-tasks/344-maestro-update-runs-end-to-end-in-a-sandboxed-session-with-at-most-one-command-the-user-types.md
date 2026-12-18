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

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q002 (2026-12-18T12:13:35.094Z)

Question:

> # Task 344: the host refresh re-added project-local hooks to .claude/settings.json
>
> After `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-344 refresh:runtime`, the worktree's .claude/settings.json gained ~200 lines: every Maestro hook (PreToolUse guards, SubagentStart/Stop, SessionStart, UserPromptExpansion, ...) as project-local commands running `$(git rev-parse --show-toplevel)/.claude/scripts/*.cjs`.
>
> Task 290 (fe0405d9, "run Maestro's hooks only from files a sandboxed session cannot replace") removed exactly these. Likely cause: task 344 raised the protected-plugin floor to 0.16.117, the installed plugin on this machine is 0.16.116, so the installer no longer sees a protected copy and falls back to local hooks. Those would run from a worktree path a session can write, and duplicate the plugin's hooks.
>
> Everything else from the refresh looks right (.claude/scripts mirrors, maestro.json runtimeVersion 0.16.117, parity + affected tests: 7 files, 215 passed).
>
> What I propose, if unanswered: commit task 344 WITHOUT .claude/settings.json (leave it unstaged; the user restores it on the host with `! git -C /Users/samueldaigle/Documents/gits/maestro-task-344 restore .claude/settings.json`), and note in the report that after the merge the user should update the installed plugin to 0.16.117 (/plugin, then /reload-plugins) before the next refresh:runtime, or the same fallback recurs.
>
> Options:
> 1. Exclude settings.json (proposed) — keeps 290's guarantee; the floor raise stays as agreed.
> 2. Commit settings.json as-is — re-introduces hooks run from writable paths (security trade-off; needs the user).
> 3. Re-open the floor decision (e.g. keep reconcile's report-reconcile entry from forcing a floor raise) — scope change back to @backend.

Answer:

> Option 1. Commit task 344 without .claude/settings.json and leave it unstaged; nothing that re-adds project-local hooks may be committed. I am handing the user the restore command. In your report, add that this repo must update its installed plugin to 0.16.117 (/plugin, then /reload-plugins) before the next refresh:runtime, or the same local-hook fallback comes back. Do not re-open the floor decision. Your commit and merge approvals proceed as usual.

### q001 (2026-12-18T12:13:39.183Z)

Question:

> # Task 344: host refresh needed before the commit stop
>
> Task 344's plugin changes are complete and reviewed (uncommitted on task-344). The container cannot write .claude/scripts or .claude/settings.json, so please have the user run on the HOST:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-344 refresh:runtime
>
> Reply when it has run (or paste its output). I will then re-run the parity test and the affected tests, and only then send the commit request.
>
> If unanswered I wait; I will not commit with stale mirrors (parity.test.ts red for that reason only).

Answer:

> pnpm refresh:runtime has run on the host (you already checked its result: mirrors, runtimeVersion 0.16.117, parity and affected tests green). Continue as q002 says.
