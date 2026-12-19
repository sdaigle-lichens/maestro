# 358 — manager review brief (round 1)

## Goal
A confined (channel-only) agent keeps tools.Skill refused by the 223 check, but both the refusal text and its injected skill list now give each injected skill's absolute SKILL.md path to Read where it runs, or name the skill as not readable there (no path).

## Deviations
- Unit tests are not written yet: the Backend workflow's @test step writes them (the four required cases are handed over as test hints).
- .claude/scripts mirrors are not refreshed: read-only in this container; the user will be asked for `! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-358 refresh:runtime` before the commit stop.

## Decisions
- Paths come from a new skillReadPaths(roots, ids) in skill-resolve.ts, reusing walkProjectSkillIds (so nested ids resolve to nested folders). Roots tried in order: worktree, project folder, main checkout; the first readable SKILL.md wins.
- A plugin id (contains `:`) or an id no root holds: "not readable where you run", no path.
- Refusal stays deny; only the two exact Skill-refusal strings (new isSkillToolRefusal) get the path list appended. Every other 223 refusal text is unchanged. If the list cannot be built, a generic "read SKILL.md with tools.Read" sentence is used.
- Only channel-only agents get the new wording in the injected list; other agents keep the old text.
- plugin.json 0.16.124 → 0.16.125 (patch).

## Touches
- apps/maestro/src/core/skill-resolve.ts, repl-code.ts, channel-write-guard.ts, plugin-entries/maestro-session.ts
- plugins/maestro/scripts/maestro-inject-agent-context.js, maestro-channel-write-guard.js
- plugins/maestro/scripts/lib/maestro-session.cjs (rebuilt), plugins/maestro/.claude-plugin/plugin.json

## Sibling impact
- Shares plugin.json version and the rebuilt libs with the B task of this epic: merge order this task, then B rebases (as the ticket says).
- channel-write-guard.ts was also touched by 350 (already merged into this base).

## Questions
- skill-resolve.ts now feeds text into a guard's refusal message but makes no decision, so it was not added to guarded-files.txt. Leave it off (builder's call) or add it?

## Verified
Uncommitted work on top of 38c33a1f. Type check passes; affected tests 675 passed in 13 files. The parity test fails only on the stale .claude/scripts mirrors, which need the refresh. full verification left to the landing.
