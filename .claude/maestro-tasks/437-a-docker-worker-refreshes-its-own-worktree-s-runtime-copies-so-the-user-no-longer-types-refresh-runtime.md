# A Docker worker refreshes its own worktree's runtime copies, so the user no longer types refresh:runtime

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Code, tests, published skill text and a plugin version bump. Today a Docker worker that changes a plugin script, lib source or the orchestrator template must have the user run `pnpm --dir <worktree> refresh:runtime` on the host. The user chose to let the worker do it in its container (follow-up of 384; read the last section of notes/384-trusted-host-refresh-shapes.md first). This replaces the recorded decision that the refresh is always a host step for Docker workers; it changes nothing for host workers or for the main checkout, whose `.claude/scripts` stays read-only in the container.

First step, before any other change: in this worker's own container, run a small node script through Bash (the way the refresh will write, not the Edit tool) that writes and restores a file under this worktree's `.claude/scripts`, and check that `.claude/settings.local.json` cannot be replaced. If the write fails, or a hook or auto mode refuses it, stop, change nothing, and report blocked with the exact error: the manager then returns to shape (c) of the note.

Then: inside a Docker worker, `pnpm refresh:runtime` run in its task worktree does everything the host run does to tracked files except settings. It rebuilds the plugin libs, copies the mirrors, removes retired ones, syncs the orchestrator's managed regions and description, renders HANDOFFS, stamps runtimeVersion, syncs the checkout's own handoff and report seeds and the generated agents' recorded plugin version. It writes the tracked ignore files (root gitignore, formatter ignore files) like the host run. It never writes `.claude/settings.json`, `.claude/settings.local.json`, git excludes or git hooks. The settings writes are skipped on purpose by an explicit installer option that the repo's refresh script passes in a container, never by catching the write error: the installer merges settings in the middle of its run, so a caught error would silently skip later steps. The option belongs to the plugin's installer, whose default behaviour is unchanged for every other caller. The run ends by saying that settings were skipped. To know whether the host is still needed, it computes in memory what the installer plus this repo's hook strip would leave in the tracked `.claude/settings.json`: only when that differs from the current file does it print the existing exact host command and exit non-zero. It never judges by the git-ignored `settings.local.json`, whose sandbox entries depend on the worktree's own path and would differ in every worktree: it only lists that file as skipped. In a container it refuses to run on any checkout other than the worker's own linked worktree.

Change every instruction that forbids or hands off the refresh for a Docker worker in the same task, including messages in source code: the container paragraph of the runtime instructions, the containerized-worker and branch-conflicts references of land-the-task, the refresh passages of the manager's merging reference, the conflict message of the task-status script, and this repo's own skills and rule that repeat it. The new rule: a Docker worker runs it itself once its plugin changes are complete, and again in its merge turn whenever plugin files or their sources changed on either side, even when the merge had no conflict. Order in the merge turn: merge the handed commit, resolve sources, `plugin.json` and `.claude/maestro.json` first (the installer refuses a maestro.json it cannot parse), refresh, run the parity test, commit, then `tested`. It asks for the host command only when the run says so. For this task itself, the worker bumps the plugin.json patch on its branch before the refresh, and re-bumps in its merge turn, before the refresh, if main's version is equal or higher (`just verify` fails on an unbumped plugin change). The manager's merging reference keeps deferring to the epic's merge plan on who bumps. `refreshRuntimeWords` has no caller: delete it with its tests, its two plugin-entry re-exports and its mentions in the skills rather than rewriting it, after confirming that. The merge gate that asks the user before a branch changing files the host runs is merged stays exactly as it is.

This worker's image still carries the old text that forbids the refresh in a container. For this task the new script may be run in this container once it exists, on this worktree only; that is the live check. If a hook or auto mode still refuses it, do not work around it: report the refusal and ask for the host command.

## Acceptance criteria

- [ ] The first-step write check ran in the live container before other changes, and the done report quotes its result
- [ ] In this task's own container, `pnpm refresh:runtime` completes on the task's real plugin change, a second run changes nothing, and parity.test.ts passes with no host refresh; a refusal by a hook or auto mode is reported as an unmet criterion, never worked around
- [ ] A test compares the tracked files after a container-mode refresh and a host-mode refresh of the same changed checkout (changed script, lib source, template, seed and version, plus a retired mirror): they are identical except for the settings files, tracked ignore files included
- [ ] Tests show that container mode leaves both settings files, git excludes and git hooks byte-identical, and passes when settings.local.json cannot be replaced
- [ ] Tests show that an ordinary script change in a fresh worktree exits 0 without asking for the host, that a branch changing what the installer leaves in the tracked settings.json gets the exact host command and a non-zero exit, and that container mode refuses the main checkout and a worktree that is not the worker's own
- [ ] A test shows that a maestro.json left with conflict markers is refused with a message saying to resolve it and run the refresh again
- [ ] Tests show that host-mode refresh and every other installer caller behave as before
- [ ] No instruction in the plugin, source messages, this repo's skills or rules still tells a Docker worker that it can never refresh or must always hand it to the user; the wording tests are updated
- [ ] The existing merge-trust-288 tests, which require the user's recorded answer for a branch changing `.claude/scripts` or `plugins/`, pass unchanged
- [ ] The guarded files changed got the independent review their guard list requires, and the full verification passes at the landing

## Touched surfaces

- scripts/refresh-runtime.mjs
- plugins/maestro/scripts/maestro-install.js
- plugins/maestro/scripts/maestro-task-status.cjs (message only, guarded)
- apps/maestro/src/core/runtime-instructions.ts
- apps/maestro/src/core/worker-runtime.ts (delete refreshRuntimeWords, guarded)
- apps/maestro/src/core/plugin-entries/maestro-epic.ts, maestro-worker-runtime.ts (drop the re-export)
- plugins/maestro/skills/land-the-task/SKILL.md (pointer line, pinned by a test), references/containerized-worker.md, branch-conflicts.md
- plugins/maestro/skills/maestro-manager/references/merging.md
- .claude/skills (task-queue, updating-maestro, installing-maestro, maestro-architecture), .claude/rules/plugin-publishing.md
- apps/maestro/.claude/skills/plugin-libs-parity (SKILL.md, epic-bundle.md, worker-runtime-bundle.md)
- apps/maestro/test/core (refresh, installer, wording and worker-runtime tests)
- plugins/maestro/scripts/lib/*.cjs, .claude/scripts mirrors, .claude/skills/maestro/SKILL.md (generated)
- plugins/maestro/.claude-plugin/plugin.json (version, patch; the worker bumps on its branch and re-bumps in its merge turn if main's is equal or higher)
- Starts after 433 and the lone-task.md fix have merged; parallel OK with 436 (no shared files)
- The manager, not the worker, records the replaced decision in the epic's decision file

## Blocked by

- `384-exploration-a-trusted-host-refresh-of-a-docker-worker-s-runtime-mirrors-so-the-user-no-longer-types-refresh-runtime.md`
- `433-agent-replies-carry-only-relevant-facts-and-don-t-repeat-what-the-main-session-already-knows.md`
