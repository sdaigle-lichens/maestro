# A Docker worker cannot write into the main checkout except its shared records, and its scribe stamp lands in its own worktree

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Docker workers have been writing into the main checkout instead of their task worktree. In tasks 245 and 246 (epic manager-worker-messaging), and very likely in 237 here, the scribe step's code-graph stamp edited .claude/skills/maestro-architecture/SKILL.md and scribe-output/maestro-architecture.ast.json in the main checkout. Those uncommitted edits conflicted with the task branch, and the host merge was refused until the user reverted them by hand. Today the container mounts the whole repository root writable and lays only a few read-only paths over it (the settings, .claude/scripts, .claude/hooks, .git). Task 082's write guard already refuses Write/Edit tool calls into the main checkout. So the stray writes most likely came through a shell command or CLI, which no path check on tool input can see.

Wanted: the container mounts the main checkout read-only. Writable mounts are laid back over exactly the folders a worker legitimately writes there, and the task worktree stays writable as today. Steps:

(1) List from the code, before changing anything, every path in the main checkout that a Docker worker or the runtime scripts it runs write. Candidates: the task queue (status.json, claims, task and review files), the epic folders (inbox, state), the handoff channels, the per-session state under maestro_sessions, and approval request files. Record the list in the task notes.

(2) Make each of those writable with one mount per whole folder, never per file. The records are written atomically (a temp file renamed over the old one), and a rename over a single-file bind mount fails. The existing comment on the read-only .git mount describes the same trap.

(3) Assumed, unverified: the stamp lands in the main checkout because a Docker worker is launched from the main checkout, so its session's project directory is the main checkout, and the code-graph stamp (or whatever writes those files) resolves its target from it. Confirm the real cause first. Then make the scribe step write the stamp into the worker's own worktree, so that with the read-only mount the scribe step still succeeds instead of stalling on a refused write. If the cause is in code-graph rather than in this repository, make the Maestro side route the stamp to the worktree if it can, and record the code-graph fix as a follow-up for the manager.

(4) A write the mounts refuse must leave the worker with a message that names its worktree path. This is either the existing write guard's message or a new one for the read-only failure, including messages in source code.

Host workers are unchanged. Deliberately not covered: the writable shared folders still let a worker edit any task file or status.json there, which is the same as today. Includes code in the worker launcher's mount list (and possibly the write guard), tests for the mount list, a live check in a real container, the plugin version bump (patch), regenerated libs, refresh:runtime mirrors, the parity test, and the docs that describe the container mounts.

## Acceptance criteria

- [ ] Every path a Docker worker writes in the main checkout is listed from the code in the task notes before the mounts change
- [ ] The main checkout is mounted read-only in the container, with one writable folder mount for each listed shared folder (never a single-file mount over an atomically rewritten record) and the task worktree writable as today
- [ ] Proven live in a real container: claim, status update, epic report into the inbox, epic state, a channel payload and the session state all still work, and a file-tool write, a shell redirect and a cp into another main-checkout path all fail
- [ ] The cause of the stamp landing in the main checkout in 245/246 is confirmed and recorded. In a live Docker run the scribe stamp succeeds and edits the worktree's copy of the skill and scribe-output, not the main checkout's. A cause in code-graph is recorded as a follow-up for the manager
- [ ] A write refused by the read-only mount leaves the worker with a message naming its worktree path
- [ ] Host workers are unchanged (tests)
- [ ] Tests cover the mount list; the full suite is green; plugin version bumped (patch), libs regenerated, refresh:runtime run, the parity test passes, and the docs describing the container mounts are updated

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (workerMounts, READONLY_PATHS) and its plugin-entries bundle; plugins/maestro/scripts/maestro-worker-runtime.cjs
- apps/maestro/src/core/worktree-write-guard.ts (MAIN_CHECKOUT_SHARED_DIRS, refusal message), if the message lives there
- Wherever the scribe stamp resolves its target (scribe agent, code-graph invocation)
- tests under apps/maestro/test
- plugins/maestro/.claude-plugin/plugin.json (version); generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- .claude/skills/maestro-architecture and the docs describing the container mounts
- Merge order: 238, 240 and 222 merge before this task, which rebases onto them (all touch the worker launcher or Docker writes); parallel OK with 217, whoever merges second rebases; on the plugin version and generated libs, whoever merges later rebases, runs pnpm refresh:runtime and takes the next patch version
- 281 (a Docker worker cannot delete or move another worktree's git registration) also rebuilds workerMounts: it mounts .git/worktrees read-only with only the worker's own entry writable over it. Merge order 281 then this task; this task rebases onto it and keeps those narrowed .git/worktrees mounts when re-laying the writable mounts

## Manager direction

- 2026-12-06 (note n023 from manager-worker-messaging): their tasks 250 and 252 write from inside a Docker worker through `maestro-epic.cjs`, and both must keep working. 250 writes a new kind of epic inbox entry for a worker's clarifying question, and the answer goes into the worker's task file in the queue folder. 252 writes post-mortem items into per-epic storage in the epics folder. Keep the queue and epics folders writable as whole folders, including entries and subfolders created after launch. If this task ends up narrowing either folder, stop and report to the manager first, because that epic must be told.
- 2026-12-06 (note n024 from manager-worker-messaging): a fourth case, while Docker workers 248 and 251 were running. A full stamp pass in the main checkout bumped and set `last-update` to main's HEAD (c36d825) in these files: `.claude/skills/maestro-architecture`, `apps/maestro/.claude/skills/global-stores` and `plugin-libs-parity` SKILL.md, `scribe.config.json` (1.63 to 1.64), and the matching `scribe-output/*.ast.json` and `*.enriched.json`. None of them matched either worker's branch or worktree. So the stamp ran rooted at the main checkout and against main's HEAD, not the task's: the stamped version and commit are wrong too, not just the location. This supports the unverified cause in (3), that the project root is the launch cwd or `CLAUDE_PROJECT_DIR` rather than the worktree. Note that `apps/maestro/.claude/skills` and `scribe.config.json` are hit too, so the read-only check must cover nested `.claude` folders and root config files, not only the root `.claude/skills`.
- 2026-12-06 (note n025 from manager-worker-messaging): a fifth case, around 21:20 UTC after commit 7d65838. `plugin-libs-parity` SKILL.md went 3.32 to 3.33 with `last-update` 7d65838, and the global-stores, maestro-architecture and plugin-libs-parity `scribe-output/*.ast.json` were regenerated in the main checkout. Only worker 248 was active then (resumed after a host reboot, ran its scribe and test steps); 251 was idle. So it points at 248's scribe step (assumed, not proven), and a resumed worker does it too. A separate cause with the same symptom: when a Docker worker asks the user to run `! pnpm refresh:runtime` on the host, the user runs it in the main checkout, which rewrote main's `.claude/maestro.json` (runtimeVersion bump, a removed `syncedFrom`) instead of the worker's worktree. The read-only mount does not catch that, because it runs on the host. Check where a Docker worker's host-command requests come from and make them name the worktree (for example `pnpm -C <worktree> refresh:runtime`). If that is bigger than a message change, record it as a follow-up for the manager instead.
- 2026-12-06 (finding from the manager of code-graph's epic concept-skills-auto-update, checked by this manager): the main-checkout stamps in n024 and n025 come mostly from code-graph's own Stop/SubagentStop hook running in the **manager's** session in the main checkout, not from a worker's scribe step. At each stop, `refresh-skills --hook` re-extracts changed concepts and, when concepts are behind HEAD, starts a background unattended update that stamps against main's HEAD, regenerates `scribe-output/*.ast.json` and `*.enriched.json`, and commits its own files as `docs(skills): unattended update (...)` (it leaves them uncommitted while a merge or rebase runs or a file is dirty). It also holds `scribe-output/.refresh-skills.lock`, which caused a 90 s merge lock wait. Verified: `scribe-output/update-skills-report.md` says `started by: the code-graph Stop/SubagentStop hook`; commits cf9e01f, 0409851, 684df05 and 1991d3f (committed on main one minute after this manager's own commit, with only manager activity) are all such runs. Consequences for this task: the read-only main checkout for Docker workers is still wanted, but it will not stop these writes, which happen on the host. Before working on routing the scribe stamp to the worktree, confirm a worker's scribe step really writes to the main checkout at all (code-graph 0.3.56, task 088, already makes a command run from a linked worktree act on that worktree); if it does not, drop that part and say so in the done report. The host-side fix belongs to code-graph (its task 094, version 0.3.62: the hook does nothing at a stop while any linked worktree's branch is unmerged, and the refresh lock records its holder). Interim workaround on the host: `CODE_GRAPH_AUTO_UPDATE=0` in the manager's environment.
- 2026-12-06: the n025 follow-up (make a Docker worker's host refresh request name its worktree) moved to its own task, 258, which merges before this one. Do not do it here.

## Blocked by

None — can start immediately
