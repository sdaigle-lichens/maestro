# A Docker worker starts in its own task worktree without losing the guards it has while it starts in the main checkout

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today a Docker worker's agent container starts Claude Code with the main checkout as its working directory (`workerRunArgs` passes `-w <repo root>`), and works in its task worktree through an extra allowed directory. Because of that, code-graph, which picks its root from `--root`, then `CLAUDE_PROJECT_DIR`, then the working directory, stamps skills in the read-only main checkout unless every agent passes `--root`, and code-graph's own Stop/SubagentStop hook never passes it (worker 256's report; code-graph's manager prefers this fix to a change on their side). Make a Docker worker start in its task worktree, so its working directory and `CLAUDE_PROJECT_DIR` are the worktree, while keeping every protection it has today.

The exploration and a plan review were done with the user on 2026-12-11. Most of the design is decided below. Two parts still need a design stop before building (marked **Design stop**): present the chosen option, the alternatives rejected and why. Read the concept skills (maestro-architecture with its session-state sub-concept, task-queue, updating-maestro, installing-maestro, maestro-config-model, plugin-libs-parity) and the epic's EPIC.md decisions before the design stop.

**1. Launch.** The agent container runs with `-w <worktree>` and `CLAUDE_PROJECT_DIR=<worktree>`. The prepare step (`workerPrepareArgs`) still runs from the repository root, since it creates the worktree. A task with no number (no worktree path) keeps the repository root as its working directory. `containerSettingsOverride` adds the main checkout, not the worktree, as an additional directory, so the worker does not prompt when it reads the task file and `status.json` or writes channel files there.

**2. Settings, hooks and the security trade-off. Design stop; the trade-off is the user's decision.** With the worktree as project, Claude Code loads the worktree's `.claude/settings.json` and `settings.local.json`, and the hook command (`SCRIPTS_VAR` in `hook-registrations.ts`, git's top level from the hook's working directory) resolves the worktree's `.claude/scripts`. Today all three come from the main checkout, read-only, with a filtered `settings.local.json` (hooks and read block removed) and 186's read-block lift on `settings.json`.
- Do not mount anything read-only over the worktree's tracked `.claude/settings.json` or `.claude/scripts`. A rebase, checkout or reset that changes them would fail with Read-only file system (every plugin task changes the mirrors, and the epic relies on the second task to merge rebasing). A filtered `settings.json` would show as modified and could be committed. A missing target makes Docker create a root-owned placeholder in the host worktree. A single-file mount stops protecting once the file is replaced by rename.
- The worktree's `settings.local.json` is git-ignored. Prepare seeds it from main's, hooks and read block included (`writeWorktreeGrant`), so it would now load unfiltered. Mount the filtered copy read-only over it, as today for main's; being ignored, that does not hit the rebase problem. Decide and test the case of a tracked `settings.json` that sets the read block (`186`).
- Hooks run from what 290 builds: its plugin registration or protected copy, with its single firing per event (`projectOwnsHook`). Re-read 290's merged change and docs first. Hooks added through `--settings` add to the project's rather than replace them, so they would fire twice without 290's rule. If 290 still leaves the worktree's own hook registrations in effect, guard-relevant settings may go into the container's managed settings (`managedSettingsJson`, the only scope a project cannot override), generated per launch and mounted read-only from outside the repository.
- Confirm against Claude Code's documentation or a probe, and report: whether hook commands run in the session's current directory (if so, a Docker worker that `cd`s into its worktree may already run hooks from writable scripts today); whether hooks are snapshotted at session start; whether `allowManagedHooksOnly` also blocks plugin hooks (code-graph's Stop hook, the herdr hooks), which would rule it out.
- Present the trade-off as one statement of what a worker can still change. Proposed: the sandbox is off in the container, so a worker that rewrites its worktree hooks or settings can skip its own in-container stops (for example commit on its own branch without asking), but it cannot write main, forge an approval (the approvals folder is read-only and the key unreadable) or merge (host approval). The user accepts or rejects it at the design stop, and the docs say what was accepted.

**3. Config.** A worker's approval route uses the values recorded at its launch (`181`, `194`), read from main. Task 289 makes the no-record fallback read main's `maestro.json`. Do not change `projectRootCandidates` or `locateSessions`: they must still find the worktree's session state. Every other `maestro.json` reader keeps reading the checkout it runs in, including `refresh:runtime --dir <worktree>`, which must render the worktree's own file. `maestro-enable-task-routing.js` would write `use_maestro_tasks` into the worktree's tracked `maestro.json` and break the clean git status: send that write to main, or skip it in a worker.

**4. Records stay in main.** Once the worktree is the working directory, every hook that starts from it resolves to the worktree. Audit every `hookProjectDir` / `maestroProjectDirs` caller (`maestro-subagent-log.js`, `maestro-session-log.js`, `maestro-session-heartbeat.js`, `maestro-validate-tasks.js`, `maestro-enable-task-routing.js`, `maestro-session-cleanup.cjs`), the context-injection hook, `bindStartedInWorktree`, and every `path.join(<project dir>, ".claude", <shared folder>)` without `mainCheckoutRoot`. Send each record write to the main checkout. The likely silent split is channel stamping (`writeStamp` in the subagent log, `channelsRoot` in `handoff-channels.ts`), which would look in the git-ignored worktree `.claude/channels` while agents write in main. If 291's probe found that host workers already hit this, its own ticket fixes it first; otherwise fix it here. Already safe: metrics (`metricsDirFor`), tasks and epics.

**5. Session state stays in the worktree (user, 2026-12-11).** `session.json` and `log.jsonl` stay in the worktree's git-ignored `.claude/maestro_sessions/<id>/`, as task 074 designed, with the pointer in main and `restoreSessionsFrom` copying them back at merge. Docker workers already end with it there today (`bindSessionToWorktree`). Nothing else changes for it.

**6. Resume. Design stop.** The container's transcript folder and the herdr state file are keyed on the working directory (`containerTranscriptDir`), so both move to the worktree's key. A worker launched before the change must still resume, or the limit is stated plainly. Options: record the launch working directory in the worker record, and resume a worker with none in the old layout (`-w <repo root>`); or mount the same host transcript folder at both container targets (unverified whether `claude --resume` accepts a transcript recorded under a different working directory). Keep "no recorded launch directory resumes in the old layout" as the fallback.

**7. Injected notes and docs.** One block in `maestro-inject-agent-context.js` serves every session with a `worktree` block, and it is already wrong for host workers started in their worktree. Choose the wording by whether the session's directory is inside the worktree, not by Docker versus host. Keep the `--root` line only for sessions that moved into a worktree from main (`074`, `103`). The Docker note names `projectDir` as "the main checkout", which becomes the worktree: use `mainCheckoutRoot` or `wt.main_root`. Revisit `.claude/maestro-tasks/notes/256-main-checkout-writes.md` and every doc that tells a Docker worker's agents to pass `--root`.

**8. Ignored-mode installs (222).** In an ignored-mode install the worktree's `.claude/scripts`, settings and `maestro.json` are untracked copies (`provisionIgnoredTask`), so the rebase argument of part 2 does not hold. State the choice (read-only mounts over them are possible there) and add one test.

The change spans the launcher's source in the app's core and its plugin entry, the plugin scripts that resolve records, the context-injection hook's messages, tests, the maestro-architecture skill and worker-runtime docs, a plugin patch version bump, the regenerated plugin libs and the tracked `.claude/scripts` mirrors (`pnpm refresh:runtime` is a host step the worker hands to the user).

## Acceptance criteria

- [ ] The design stop presented the options for parts 2 and 6 with the alternatives rejected, the confirmed or refuted Claude Code behaviours of part 2, and the security trade-off, which the user approved; the done report repeats them and names the concept skills and EPIC.md decisions followed
- [ ] A Docker worker's container starts Claude Code with its task worktree as working directory and `CLAUDE_PROJECT_DIR`, and its `--settings` adds the main checkout as additional directory; prepare and a task with no number keep the repository root (tested on the run arguments)
- [ ] Inside the container a worker cannot change which hooks, guard scripts or Maestro config its own session uses, except what the user accepted at the design stop, which the docs state
- [ ] The worktree's `settings.local.json` the session loads has no hooks and no read block (test); the case of a tracked read block is handled and tested
- [ ] A rebase in the worktree that changes `.claude/scripts` files and `.claude/settings.json` works in the container, and git status in the worktree is clean right after launch (enable-task-routing included)
- [ ] A test shows that an edited worktree `maestro.json` does not change a guard's decision for a Docker worker started in its worktree, with and without a recorded launch value (the second relies on 289)
- [ ] A test shows that no Maestro record (status.json, claims, epic state, channels and their stamps, metrics, logs) is written under the worktree's `.claude` folder; all still land in the main checkout. A test shows the main pointer and the worktree session state both exist after a launch from the worktree
- [ ] A test shows that the container transcript mount target and the herdr state path follow the new working directory, and that a worker launched before the change resumes as designed at the design stop
- [ ] The injected worktree note is correct for a Docker worker, a host worker started in its worktree and a session that moved into one; it names the main checkout correctly and gives the `--root` advice only where it is still needed
- [ ] Ignored-mode installs: the choice is stated and tested
- [ ] The done report lists host check steps for the user: launch one Docker worker; pwd and `CLAUDE_PROJECT_DIR` are the worktree; a claim, a report and a channel hand-off land in the main checkout; hooks fire once each; code-graph's Stop hook stamps the worktree (preconditions: scribe.config.json is tracked and code-graph is in the image); git -C on the main checkout stays clean; resuming one worker launched before the change works, or the stated limit is confirmed
- [ ] just verify passes; the plugin version is bumped (patch); plugin libs are regenerated, the user ran pnpm refresh:runtime, and the parity test passes

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (workerRunArgs, workerMounts, workerPrepareArgs, containerTranscriptDir, containerSettingsOverride, managedSettingsJson, READONLY_PATHS)
- apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts and plugins/maestro/scripts/lib (generated)
- plugins/maestro/scripts/maestro-inject-agent-context.js, maestro-enable-task-routing.js, maestro-subagent-log.js, maestro-session-log.js, maestro-session-heartbeat.js, maestro-validate-tasks.js, maestro-session-cleanup.cjs, maestro-task-status.cjs (bindStartedInWorktree, writeWorktreeGrant)
- apps/maestro/src/core/gate-project.ts (hookProjectDir, maestroProjectDirs), handoff-channels.ts, hook-registrations.ts (if the hook command changes)
- .claude/scripts mirrors (refresh:runtime, host step)
- plugins/maestro/.claude-plugin/plugin.json (version)
- .claude/skills/maestro-architecture, worker-runtime docs, .claude/maestro-tasks/notes/256-main-checkout-writes.md
- Merges last in the epic, after 290 (user, 2026-12-11); 290 rewrites how hooks resolve their scripts and the Docker mounts they run under, so part 2 is designed against its merged result. 289 fixes the config fallback this task's criterion relies on
- 222 merges before this task; rebase onto it
- 283 (containerSettingsOverride, workerRunArgs): parallel OK, the second to merge rebases. Its status-line check reads "either project settings file", which become the worktree's after this task: whoever merges second points it at the right files
- 294 fixes the channel split for sessions in a linked worktree and blocks this one
- host-workers 300 (merged 57d47c32) changed the same hook, `maestro-inject-agent-context.js` (part 7's worktree and Docker notes): build on it and keep 300's size test green (the injected text stays under Claude Code's hook-output limit, every HANDOFF label present) (n030, user's decision 2026-12-13)

## Manager direction

**Part 4 (Records stay in main) moved to 294 (2026-12-11).** 294 makes channel lanes use the main checkout and gives a session started in its worktree the `worktree` block. Session state stays in the worktree, as part 5 says. Here, check only that 294's fix holds once the Docker worker starts in its worktree, and fix what is still Docker-specific.

**Correction to part 2, from 291's host probe (2026-12-11).** A host session started in a linked worktree loads the main checkout's `settings.local.json` as well as the worktree's, merged. Whether the same happens in the container is unverified. Confirm it with the other Claude Code behaviours listed in part 2, before the design stop. If it does, the main checkout's file must stay filtered too.

291 is now documentation only and no longer blocks this task.

## Blocked by

- `290-maestro-s-hooks-run-only-files-a-sandboxed-session-cannot-replace.md`
- `222-a-host-epic-worker-can-be-prepared-and-launched-in-a-project-installed-in-ignored-mode.md`
- `294-a-host-worker-s-channel-files-and-session-folder-land-in-the-main-checkout-not-its-worktree.md`
