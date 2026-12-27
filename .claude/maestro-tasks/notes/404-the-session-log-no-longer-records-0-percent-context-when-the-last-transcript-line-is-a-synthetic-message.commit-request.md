# 404: commit request

## Commit
On branch task-404, parent 6ea94f4ff03a8a67675b059d3b62e181bf95c255 (MAESTRO_WORKER_BASE). Nothing is committed yet; this asks to commit the files below as one commit.

## Proposed message
```
fix(session-log): skip synthetic transcript lines when stamping context usage (404)

deriveUsage now skips assistant lines whose model is "<synthetic>" and keeps
looking back within its 64 KB to 4 MB tail search. A transcript with only
synthetic lines stamps unknown, never 0. Rebuilds maestro-session.cjs and its
.claude/scripts mirror; plugin 0.16.158 -> 0.16.159.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Files (by path, nothing else)
- apps/maestro/src/core/session-usage.ts
- apps/maestro/test/core/session-usage.test.ts (6 new tests)
- apps/maestro/.claude/skills/log-view/sub-concepts/panes.md (one doc line, from @scribe)
- plugins/maestro/.claude-plugin/plugin.json (0.16.158 -> 0.16.159)
- plugins/maestro/scripts/lib/maestro-session.cjs (rebuilt)
- .claude/scripts/lib/maestro-session.cjs, .claude/maestro.json (runtimeVersion), .claude/agent-forks.json (from the host's refresh:runtime, per q076)

Note: this touches `.claude/` (the script mirror, version stamps and one sentence in a skill doc). The host may need the user's answer for these.

## Verified
- vitest test/core/session-usage.test.ts: 14/14 passed
- vitest test/core/parity.test.ts: 44/44 passed (after the host refresh)
- typecheck, Prettier check and ESLint: clean (@backend, @test and @reviewer)
- full verification left to the landing (the tested run in the merge turn)

## Path
@backend, manager review (m052, on-track), @test SUCCESS, @reviewer SUCCESS, @scribe SUCCESS. Task marked done.
