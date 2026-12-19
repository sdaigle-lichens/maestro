# 378 — manager review, round 1 (direction brief)

## Goal
Stop manager sessions from reloading maestro-manager (~20k tokens) on events: load once per session, re-invoke only when the text is no longer in context.

## Deviations
- Trigger evidence came from a user-run host scan (.scratch-378/manager-loads.py; summary in .scratch-378/trigger-evidence.md in the worktree). Named trigger: the epic channel MCP instructions ("handle it with the maestro-manager skill") plus the skill's own description ("Use when ... a worker session sends a report ..."), with nothing saying the text stays in context. ~23 real loads followed a compaction, 7 an inbox Monitor event, the rest a user turn or mid-turn "reloading the spawning rules / launch steps".
- maestro-epic.cjs ("A manager that is closed") and maestro-task-status.cjs ("escalation command is in the maestro-manager skill") were ruled out (no load followed them): left unchanged.
- No existing test pinned the changed text, so no test edit; plugin-entries untouched, no lib rebuild, no refresh:runtime needed.

## Decisions
- Channel instructions: "handle it with the maestro-manager skill text already in this conversation. Invoke that skill again only when its text is no longer in context (a new session, or a compaction that dropped it), never once per event." Safety line, reports step and test-event rule unchanged.
- SKILL.md: description keeps every "Use when" trigger, adds "Invoke it once per session"; new opening paragraph "Load this skill once per session" (no reload to reread a section still present; a summary that only mentions the skill does not count as the text being in context).

## Touches
plugins/maestro/scripts/maestro-epic-channel.cjs, plugins/maestro/skills/maestro-manager/SKILL.md, plugins/maestro/.claude-plugin/plugin.json (0.16.137 → 0.16.138). Tests to add at @test: pin the new wording.

## Sibling impact
Shares maestro-manager SKILL.md with the Docker/host runtime task: whichever merges second merges main in, re-applies, re-bumps.

## Questions
Criterion 2 (one load per session + ≤1 per compaction) can only be shown by a user-run transcript scan after a manager runs on 0.16.138 — OK to report it as a post-landing check, or must it gate the landing?
