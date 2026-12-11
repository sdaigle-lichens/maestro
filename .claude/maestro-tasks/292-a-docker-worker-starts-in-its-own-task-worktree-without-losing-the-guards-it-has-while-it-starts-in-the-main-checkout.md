# A Docker worker starts in its own task worktree without losing the guards it has while it starts in the main checkout

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today a Docker worker's agent container starts Claude Code with the main checkout as its working directory (the launcher passes the repository root as the container's working directory), and works in its task worktree through an extra allowed directory. Because of that, code-graph, which picks its root from --root, then CLAUDE_PROJECT_DIR, then the working directory, stamps skills in the read-only main checkout unless every agent passes --root, and code-graph's own Stop/SubagentStop hook never passes it (worker 256's report; code-graph's manager prefers this fix to a change on their side). The goal is that a Docker worker starts in its task worktree, so its project directory is the worktree, while keeping every protection it has today.

This ticket states the problems; the solution is not chosen yet. Before designing, read the project's concept skills (maestro-architecture, task-queue, updating-maestro, installing-maestro, maestro-config-model, plugin-libs-parity) and the epic's EPIC.md decisions, and pick the approach that fits them. Present the chosen approach, the alternatives rejected and why, at the design stop before building. The problems a solution must answer:

1. Guards move into files the worker can write. With the worktree as the project directory, Claude Code loads the worktree's own .claude/settings.json and settings.local.json, and every Maestro hook resolves its script from the worktree's .claude/scripts (the hook command resolves the scripts folder through git's top level). Today those come from the main checkout, which is read-only in the container, with a filtered settings.local.json (hooks removed) and 186's read-block lift on settings.json. Simply mounting the worktree's copies read-only breaks git in the worktree: a rebase, checkout or reset that changes those tracked files fails with Read-only file system (every plugin task changes the .claude/scripts mirrors, and the epic's tickets rely on the second task to merge rebasing); a filtered settings.json shows as modified and can be committed; a missing target makes Docker create a root-owned placeholder file in the host worktree; and a single-file mount stops protecting once the host replaces the file by rename. Passing a copy through --settings does not replace the project's own settings, it only adds to them (assumed, unverified: confirm against Claude Code's documentation). Leaving them writable means a worker could weaken its own in-container commit stop; the main checkout stays read-only and the merge into main still needs the user's approval on the host. The trade-off is a security decision the user makes at the design stop.
2. Guards and hooks read their config from the worktree's copy. The approval guard and the context-injection hook read .claude/maestro.json from the working directory or CLAUDE_PROJECT_DIR before the main checkout, and about 40 plugin scripts read that file. A worker that edits its worktree's maestro.json could change manager_approval, routing or gates for itself. Task 291 already set the rule for its own setting: read from the main checkout only, because the worker can edit its worktree's copy.
3. Records could silently split into the worktree. Today a write that resolves to the working directory or CLAUDE_PROJECT_DIR lands on the read-only main mount and fails loudly. After the change it would succeed silently in the worktree's tracked copies (the queue's status.json, claims, epic state, channels, metrics, logs, session state). Most code resolves the main checkout first, but the session-pointer binding that host workers use since 204 and the context-injection hook start from CLAUDE_PROJECT_DIR; every such path needs an audit.
4. Kept conversations and resume. The container's transcript folder is keyed on the container's working directory, so its mount target and the herdr state file path change, and a worker launched before the change must still be resumable, or the limit must be stated plainly.
5. The injected worktree notes for a Docker worker (its shell does not start in the worktree; pass --root) become false and must change; the --root advice stays only where it is still needed. The 256 notes file and docs that tell agents to pass --root are revisited too.
6. The prepare step still runs from the repository root, and a task with no number keeps a defined working directory.

The change spans the launcher's source in the app's core and its plugin entry, the plugin scripts that resolve config and records, the context-injection hook's messages in source code, tests, the maestro-architecture skill and worker-runtime docs, a plugin patch version bump, the regenerated plugin libs and the tracked .claude/scripts mirrors (pnpm refresh:runtime is a host step the worker hands to the user).

## Acceptance criteria

- [ ] The done report names the approach chosen for each of problems 1 to 6, the concept skills and EPIC.md decisions it followed, and the alternatives rejected; the user approved the security trade-off of problem 1 at the design stop
- [ ] A Docker worker's container starts Claude Code with its task worktree as working directory and CLAUDE_PROJECT_DIR (tested on the run arguments)
- [ ] Inside the container a worker cannot change which hooks, guard scripts or Maestro config its own session uses, unless the user explicitly accepted that at the design stop and the docs say so
- [ ] A rebase in the worktree that changes .claude/scripts files and .claude/settings.json works in the container, and git status in the worktree is clean right after launch
- [ ] A test shows that an edited worktree maestro.json does not change a guard's decision for a Docker worker
- [ ] A test shows that no Maestro record (status.json, claims, epic state, channels, metrics, logs, session state) is written under the worktree's .claude folder; all still land in the main checkout
- [ ] A test shows that the container transcript mount target and the herdr state path follow the new working directory
- [ ] The injected worktree notes for a Docker worker no longer say its shell starts outside the worktree, and say whether --root is still needed
- [ ] The done report lists host check steps for the user: launch one Docker worker; pwd and CLAUDE_PROJECT_DIR are the worktree; a claim, a report and a channel hand-off land in the main checkout; hooks fire; code-graph's Stop hook stamps the worktree (preconditions: scribe.config.json is tracked and code-graph is in the image); git -C on the main checkout stays clean; resuming one worker launched before the change works, or the stated limit is confirmed
- [ ] just verify passes; the plugin version is bumped (patch); plugin libs are regenerated, the user ran pnpm refresh:runtime, and the parity test passes

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (workerRunArgs, workerMounts, containerTranscriptDir, containerSettingsOverride, READONLY_PATHS)
- apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts and plugins/maestro/scripts/lib (generated)
- plugins/maestro/scripts/maestro-inject-agent-context.js, maestro-approval-guard.js, maestro-task-status.cjs (session-pointer binding), other scripts that read maestro.json
- apps/maestro/src/core/gate-project.ts, hook-registrations.ts (if the hook command changes)
- .claude/scripts mirrors (refresh:runtime, host step)
- plugins/maestro/.claude-plugin/plugin.json (version)
- .claude/skills/maestro-architecture, worker-runtime docs, .claude/maestro-tasks/notes/256-main-checkout-writes.md
- Merges last in the epic, after 290 (user, 2026-12-11). 290 rewrites how hooks resolve their scripts and the Docker mounts they run under; this task designs against 290's result, so re-read 290's merged change and its docs before designing problem 1
- 283 (containerSettingsOverride, workerRunArgs): parallel OK, the second to merge rebases
- 222 merges before this task; rebase onto it

## Blocked by

- `291-a-host-worker-can-write-only-to-its-own-worktree-and-maestro-s-shared-records.md`
- `290-maestro-s-hooks-run-only-files-a-sandboxed-session-cannot-replace.md`
