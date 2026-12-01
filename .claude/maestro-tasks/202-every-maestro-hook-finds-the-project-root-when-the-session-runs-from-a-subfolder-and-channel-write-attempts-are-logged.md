# Every Maestro hook finds the project root when the session runs from a subfolder, and channel write attempts are logged

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Task 190 moved only the gate hooks onto the checkout-root resolver in gate-project.ts. Six hooks still assume the hook payload's cwd is the project root: session-log, session-heartbeat, enable-task-routing, session-cleanup, subagent-log and validate-tasks (list from trial-snags.md #4; confirm each). Route each through the same resolver so a session started in a subfolder of the checkout (or of a task worktree) writes its log, heartbeat, routing flag, cleanup and task validation for the right project, with a subfolder-cwd test per hook. Also, for the intermittent auto-mode denials of channel payload writes in worktree runs (trial-snags.md #5): the channel write guard logs every attempted channel path, its decision and the session to a file that outlives the session, so the next denial can be diagnosed; no behaviour change to the guard. Add the missing row for the PreToolUse human-review gate to the maestro-architecture skill's hooks table. Includes messages in source code, tests, rebuilt generated libs, refreshed `.claude/scripts` mirrors (the user runs `pnpm refresh:runtime`) and a plugin patch bump.

## Acceptance criteria

- [ ] Each of the six hooks resolves the project root from a subfolder cwd (checkout and task worktree); a test per hook covers it
- [ ] The channel write guard appends each attempted channel path, its decision and the session to a log file that survives the session; a test covers it
- [ ] maestro-architecture's hooks table has a row for the PreToolUse human-review gate
- [ ] Full suite green; plugin.json patch bump, generated libs rebuilt, .claude/scripts mirrors refreshed

## Touched surfaces

- apps/maestro/src/core/gate-project.ts (existing resolver, owner: this task), the six hooks' plugin-entries and plugins/maestro/scripts copies, maestro-channel-write-guard.js
- generated libs, .claude/scripts mirrors
- .claude/skills/maestro-architecture/ (hooks table)
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 200 and the commands task (shared: libs, plugin.json): merge order 200, commands task, then this task, which rebases

## Blocked by

None — can start immediately
