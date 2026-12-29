# Commit request: task 422 (branch task-422)

Commit on task-422, on top of base 35f425958bda4ef6395ae285273b635df8646642 (the current HEAD, since nothing is committed yet).

## Verified
Run in the container on the uncommitted tree, after the host refresh:
- vitest: 8 files, 120 tests passed (parity, skill-choice-check-422, plugin-skill-descriptions-422, 337, 246, 412, 251, land-the-task-core-420)
- earlier on the same code: `just typecheck` ok, `just check` Prettier clean

Full verification left to the landing: the `tested` run of the merge turn.

## Check command (criterion met)
- First run: rows 0 to 22 matched.
- Row 23 showed error because of a script bug, fixed in rounds 3 and 4. Its rerun gave none / none.
- All 24 requests match. The output is in .claude/maestro-tasks/notes/422-check-output.md and goes in the merge request.

## Files (staged by path)
- plugins/maestro/skills/*/SKILL.md (15), plugins/maestro/scripts/maestro-epic-channel.cjs, plugins/maestro/.claude-plugin/plugin.json
- apps/maestro/test/core/: plugin-skill-descriptions-422.test.ts (new), skill-choice-check-422.test.ts (new), epic-doorbell-246, epic-doorbell-337, maestro-manager-core-412, manager-spawn-251-skill
- scripts/skill-choice-check.mjs (new)
- Refresh output (host-run): .claude/maestro.json (runtimeVersion 0.16.174 -> 0.16.175), .claude/agent-forks.json (pluginVersion 0.16.174 -> 0.16.175 for reviewer--cold-review)
- Header comment added to plugin-skill-descriptions-422.test.ts (manager direction r380): a changed description also needs the user's run of `node scripts/skill-choice-check.mjs --old <base>` before the merge.

## Out-of-scope files: left out (user decision, r380)
.claude/rules/plugin-publishing.md and .claude/skills/maestro-review-checklist/SKILL.md were restored from base 35f42595 and are not in the commit. The test header comment above replaces the rule bullet.
