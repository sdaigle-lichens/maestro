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

## Commit request (round 1)

Proposed commit on task-358, on top of 38c33a1fac4b5ff6a055fc70d95460da47306e00 (the base 38c33a1f):

```
feat(maestro): confined agents read injected skills from their SKILL.md path (358)

tools.Skill stays refused for a channel-only agent by the 223 check; the
refusal and the injected skill list now name each injected skill's absolute
SKILL.md path readable where the agent runs (worktree, project, then main
checkout; nested ids resolve to their folder), or say it is not readable there.
Every other 223 refusal is unchanged.

- skill-resolve.ts: skillReadPaths/skillReadLines
- repl-code.ts: isSkillToolRefusal; channel-write-guard.ts: skillRefusalNote
- inject hook and channel-write guard hook use the paths for confined agents
- tests: skill-read-358(.test, -hooks.test).ts
- plugin 0.16.124 -> 0.16.125; libs rebuilt; .claude/scripts mirrors refreshed
- docs: guard-design, maestro-architecture, maestro-review-checklist

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Files staged by path: apps/maestro/src/core/{channel-write-guard,repl-code,skill-resolve}.ts, apps/maestro/src/core/plugin-entries/maestro-session.ts, apps/maestro/test/core/skill-read-358.test.ts, apps/maestro/test/core/skill-read-358-hooks.test.ts, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/{maestro-channel-write-guard.js,maestro-inject-agent-context.js,lib/maestro-session.cjs}, .claude/scripts/{lib/maestro-session.cjs,maestro-channel-write-guard.cjs,maestro-inject-agent-context.cjs} (refresh:runtime), .claude/maestro.json (runtimeVersion 0.16.125, from refresh:runtime), .claude/skills/{guard-design/SKILL.md,maestro-architecture/SKILL.md,maestro-architecture/sub-concepts/channels.md,maestro-review-checklist/SKILL.md}, scribe-output/{guard-design,maestro-architecture}.ast.json.

### Verified (for this commit)
After the host's refresh:runtime: parity.test.ts + 7 affected test files, 178/178 passed; type check passed (reviewer). Cold review SUCCESS, reviewer SUCCESS (round 2). full verification left to the landing (the merge turn's `tested` run).

Live check: will be seen when the next confined reviewer's skillsTriage shows guard-design loaded by a Read of its SKILL.md path (this run's reviewers already read SKILL.md files after the refused Skill call; the refusal now names the paths).

## Merge request (round 1)

Merge task-358 at b93fcc4e30946511daa6ae771a33263e51a58026 into the default branch, on the host (Docker worker: the merge runs only git there).
- b93fcc4e30946511daa6ae771a33263e51a58026 = 3dad2be4 (the task commit) merged with the handed default-branch commit 57a54b01. One conflict, in the generated scribe-output/guard-design.ast.json, rebuilt with `code-graph extract --all` (landing.regenerate); no hand-merged text.
- Version rule: every change under plugins/maestro bumps plugin.json; the branch carries 0.16.125 and the default branch at 57a54b01 is still 0.16.124, so no further bump is needed unless the default branch moves.
- Host-run files changed (need the user's recorded answer): .claude/scripts/{lib/maestro-session.cjs,maestro-channel-write-guard.cjs,maestro-inject-agent-context.cjs}, .claude/maestro.json (runtimeVersion only), .claude/skills/{guard-design,maestro-architecture,maestro-review-checklist}/..., plugin source under plugins/maestro/scripts.

### Verified (for this merge)
`tested --base 57a54b01` ran `pnpm verify` on b93fcc4e30946511daa6ae771a33263e51a58026: VERIFY PASSED, recorded GREEN (log: .claude/logs/verify-20261219T003928.log). full verification green on it.
