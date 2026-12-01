# Task 202 — manager direction brief (round 1)

## Goal

Every Maestro hook that assumed the payload cwd is the project root resolves the root from a subfolder
cwd (checkout and task worktree). The channel write guard keeps a log of attempts that outlives the session.
The hooks table in maestro-architecture gets the missing PreToolUse human-review gate row.

## Deviations

- A seventh hook was affected beyond the ticket's six: `maestro-session-cleanup.sh`, the plugin twin of the `.cjs` cleanup. It had the same flaw and was fixed too.
- The two cleanup twins fall back to the checkout root when the folder has no `maestro.json`, so a worktree whose config was never committed still cleans its own state. The other five hooks use the resolver strictly (a null result means they do nothing).
- The guard log records only writes into `.claude/channels` paths (allowed or denied), not every denied write: logging all denials left an untracked `.claude/logs/` in an existing test repo.

## Decisions

- Log location (user decision): `.claude/logs/channel-write-guard.jsonl` in the main checkout, gitignored via `**/.claude/logs/`. One JSON line per attempt: ts, path, cwd, decision, reason (on deny), tool, agent, session. A failed log write is ignored; the guard's verdict is unchanged.
- New resolver `hookProjectDir(cwd, env)` in `gate-project.ts`, exported through the `maestro-session` bundle.
- Plugin patch bump 0.15.32 to 0.15.33.

## Touches

- `apps/maestro/src/core/gate-project.ts`, new `apps/maestro/src/core/channel-write-log.ts`
- plugin-entries for session-log, session-heartbeat, enable-task-routing, session-cleanup, subagent-log, validate-tasks; `plugins/maestro/scripts/maestro-session-cleanup.sh`; `maestro-channel-write-guard.js`
- generated `plugins/maestro/scripts/lib/*.cjs` (rebuilt)
- `.claude/skills/maestro-architecture/sub-concepts/hooks.md` (new row plus short notes), `.gitignore`, `plugins/maestro/.claude-plugin/plugin.json`
- new test `apps/maestro/test/core/hooks-subfolder-202.test.ts` (18 tests, passing)

## Sibling impact

Tasks 200 and the commands task share the generated libs and `plugin.json`; the merge order is 200, the commands task, then this one, which rebases and rebuilds the libs. The `.claude/scripts` mirrors are stale until the user runs `pnpm refresh:runtime` (3 parity tests fail until then).

## Questions

- None for direction. For the test step: `worker-code-mode-cli-187.test.ts` has 8 failures that also occur in the main checkout without these changes (cause not diagnosed).
