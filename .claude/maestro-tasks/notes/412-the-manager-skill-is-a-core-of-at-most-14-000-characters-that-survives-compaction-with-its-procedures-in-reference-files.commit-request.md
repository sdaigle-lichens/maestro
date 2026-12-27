# Commit request: 412

**Commit:** on task-412, from HEAD 872ba51d51fc2bd103fe98d52babb3cacb78b6fe (the base: nothing committed yet).

**Verified:** on the working tree, after the host ran pnpm refresh:runtime:
- the type check passes
- 21 affected test files pass, 457 tests (parity.test.ts, worktree-merge.test.ts, the new maestro-manager-core-412.test.ts, both size-cap tests and every re-pointed wording test)

Full verification left to the landing (the tested run in the merge turn).

**Why this needs the user:** the commit changes rules, skills and settings: .claude/rules/maestro-manager-size-caps.md, .claude/skills/updating-maestro and maestro-review-checklist, the published maestro-manager skill, and .claude/maestro.json's runtimeVersion. Changes like that always need the user's own answer.

**Files staged** (only these):
- plugins/maestro/skills/maestro-manager/SKILL.md and references/*.md (7 edited, 11 new)
- plugins/maestro/scripts/maestro-epic-channel.cjs, maestro-epic.cjs, maestro-task-status.cjs
- plugins/maestro/.claude-plugin/plugin.json (0.16.163 → 0.16.164)
- .claude/scripts/maestro-epic.cjs and maestro-task-status.cjs (mirrors from the host refresh)
- .claude/agent-forks.json and .claude/maestro.json (version stamps from the refresh)
- .claude/rules/maestro-manager-size-caps.md
- .claude/skills/updating-maestro/SKILL.md and .claude/skills/maestro-review-checklist/SKILL.md
- apps/maestro/test/core/maestro-manager-core-412.test.ts (new), plus 17 test files under test/core and test/renderer

**Proposed message:**

```
feat(maestro): split the manager skill into a 14,000-character core with reference files (412)

maestro-manager SKILL.md becomes a 13,759-character core that compaction keeps
whole. It holds the load rule, the command form, every prohibition, the full
user-only list, the at-every-turn rules, one event-to-file table and a short
loop. Each procedure moves to a file under references/, read when its event
happens.

- Doorbell instruction (maestro-epic-channel.cjs) matches the new load rule
- Script hints point at existing sections: maestro-epic.cjs to closed-manager.md,
  maestro-task-status.cjs to containerized-worker.md "Merging its task"
- New maestro-manager-core-412 test: size cap, core-only rules, event table,
  no skill-folder variable in references, links, section pointers
- 17 wording tests re-pointed to the file their rule now lives in
- Size-cap rule and updating-maestro describe the new limit and where new text goes
- plugin 0.16.163 -> 0.16.164; .claude/scripts mirrors refreshed

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
