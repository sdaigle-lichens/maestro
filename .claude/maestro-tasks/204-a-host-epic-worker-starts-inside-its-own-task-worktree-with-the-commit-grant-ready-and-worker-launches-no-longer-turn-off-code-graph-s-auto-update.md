# A host epic worker starts inside its own task worktree with the commit grant ready, and worker launches no longer turn off code-graph's auto-update

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today a host epic worker's session starts in the main checkout, and its orchestrator creates the task worktree later (`maestro-task-status.cjs worktree`). Two problems follow. (1) The claude-tools 0.9.0 "Task worktree commits" sandbox grant works only for a session started inside the worktree, because that session loads the worktree's own `.claude/settings.local.json`. The grant trial in task 201 showed this: a worker started in main failed `git add` on `.git/worktrees/maestro-task-201/index.lock`, and a session started in `maestro-task-201` committed fine. (2) Code-graph's hook-started auto-update writes the main checkout from a session started there. Code-graph 0.3.56 and later skip that update in a linked worktree, and 0.3.58 also skips it cleanly when `claude` is not logged in. The user checked that a logged-out `claude -p` in the worker image exits 1 with "Not logged in".

Change how the manager launches a host worker (the spawn steps in the maestro-manager skill and any launch command Maestro builds or prints). The manager creates the task's worktree and branch first, using the existing `worktree` command and its `!` fallback for the user when the sandbox can't run `git worktree add`. It then starts the worker's `claude` session with that worktree as its working folder. The worker's orchestrator must adopt that worktree and never create a second one. The task file must be committed on main before the worktree is made, so the worker sees it.

The worktree command also supplies the grant's names for that worktree: the worktree's git directory, the shared objects folder, the branch's ref and log paths (all allowed), and `config.worktree`, `gitdir`, `commondir` (denied). Those are the names the user typed by hand for the 201 trial. Whether the command writes them into the new worktree's `.claude/settings.local.json` (gitignored) or prints them for `/setup-claude-guardrails` is a design decision: state it in the review brief. A write never touches the main checkout's settings and never widens the grant beyond those paths.

Remove `CODE_GRAPH_AUTO_UPDATE=0` from both worker launch sites (the host `claude -n` prefix and the Docker `-e`), added by 201 as a stopgap. Say in the docs that workers need code-graph 0.3.58 or later.

Assumed, unverified (confirm before designing around it): a session started inside a task worktree still finds the main checkout's claims, status.json, epic records, session state and channels, through the resolver in `gate-project.ts` that task 202 extends. Docker workers keep their current launch, except for the removed variable.

Includes messages in source code, tests, rebuilt generated libs, refreshed `.claude/scripts` mirrors (the user runs `pnpm refresh:runtime`), the maestro-manager and task-queue skill text, and a plugin patch bump.

## Acceptance criteria

- [ ] A host worker launched by the manager starts its session with its task worktree as the working folder; its orchestrator adopts that worktree and creates no other; a test covers the launch command and the adoption
- [ ] When the sandbox can't create the worktree, the manager hands the user the exact `!` command and launches only after it has run
- [ ] The worktree command supplies that worktree's grant names (allow and deny lists as in the 201 trial), never edits the main checkout's settings, and a test checks the names
- [ ] Neither worker launch site sets CODE_GRAPH_AUTO_UPDATE any more; tests updated; the docs say workers need code-graph 0.3.58 or later
- [ ] From a session started in the worktree, claims, status.json, epic reports and channel payloads still land where the manager reads them; a test covers it
- [ ] Full suite green; plugin.json patch bump, generated libs rebuilt, .claude/scripts mirrors refreshed

## Touched surfaces

- plugins/maestro/skills/maestro-manager/SKILL.md (spawn steps)
- apps/maestro/src/core/epics.ts, worker-runtime.ts (launch command, CODE_GRAPH_AUTO_UPDATE removal)
- plugin-entries and plugins/maestro/scripts/maestro-task-status.cjs (worktree command, grant names), orchestrator template if it creates the worktree
- apps/maestro/src/core/gate-project.ts (read only unless a gap is found; 202 owns it)
- generated libs, .claude/scripts mirrors, .claude/skills/task-queue and maestro-architecture text
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 202 and 200 (shared: epics.ts, worker-runtime.ts, maestro-manager SKILL.md, libs, plugin.json): merge order 202, then this task, which rebases; 200 (held for 198) rebases onto whichever lands first

## Blocked by

None — can start immediately

## Manager direction

Added before launch, from task 202's report r028.

- Start from main after 202 merges (202 adds `hookProjectDir` and takes plugin 0.15.34), so this task takes the next patch.
- Also in scope: `GITIGNORE_ENTRIES` in `apps/maestro/src/core/install.ts` and its mirror in `plugins/maestro/scripts/maestro-install.js` gain `.claude/logs/`, so a project installed through Maestro doesn't show 202's channel-write guard log as untracked. Update `installing-maestro/sub-concepts/manifest.md` (the "other two writes" section) to match. A test checks both lists carry it.
- 202 confirmed the hooks from a task worktree, but nobody has run a worktree with no `maestro.json` of its own. If your adoption path can produce one, cover it.
