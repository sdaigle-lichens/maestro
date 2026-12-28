# Manager review, round 1: task 426 (direction only)

## Goal
Every /maestro run (task or freeform) gets or adopts its own worktree; the printed worktree line carries `--session <id>`; the agent note is shorter.

## Deviations
- @backend left 23 existing tests failing, all because they expect the old rule ("no worktree needed", "no other live session", the line without `--session`, `--root` for every agent). They go to @test to update, though the dispatch said a builder fixes the tests its change breaks. The @test step comes next.
- Part 8 docs (maestro-install sandbox.md, task-queue and maestro-architecture skills) are left to @scribe, as the dispatch allowed.
- The parity test has not run yet: it needs `! pnpm refresh:runtime` on the host first, because the `.claude/scripts` mirror is stale until then.

## Decisions
- Main-checkout fallback only on a lone host run: no git repo, below the git top level, no HEAD commit, no default branch and no remote, or no task number. The same cases in a container or for an epic task are refused.
- The `--session` check refuses a malformed id, one that differs from `CLAUDE_CODE_SESSION_ID`, or one with no `maestro_sessions/<id>` folder (in the project or the registered worktree), with "Nothing was changed."
- Only the scribe role gets the skill-stamping `--root` line (the one agent that uses that tool).
- A session bound to worktree A that asks for other work gets worktree B, with its state copied; A stays as it is. A session started inside another task's worktree is refused and told to open a new session.
- Part 5 notice on the host only; Maestro state dirs and `.claude/channels` don't count as changes.
- Plugin 0.16.176 → 0.16.177; PINNED_COMMANDS_MIN_VERSION = 0.16.177.

## Touches
maestro-task-status.cjs, maestro-inject-agent-context.js, land-the-task SKILL.md, the orchestrator template and project copy (13870→13868 and 14616→14614 chars), runtime-instructions.ts, protected-plugin.ts, the generated libs, plugin.json. Agent note 1406 → 561 chars (704 for scribe).

## Sibling impact
The docker worker and manager printed-worktree line (324) now carry `--session`. Older installed copies are below the raised pinned floor.

## Questions
None.
