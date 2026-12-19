# A manager session handles each inbox event with the skill already in context instead of reloading maestro-manager

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Manager sessions reload the maestro-manager skill (about 20k tokens each time) again and again: the user's transcripts show 23, 17, 12, 12, 5 and 2 Skill(maestro:maestro-manager) calls in six manager sessions, each opened once by the typed command. First find which wording triggers the reloads, with evidence from the user's transcripts (the user runs the greps: the sandbox blocks transcripts). Candidates: the epic channel's MCP instructions (maestro-epic-channel.cjs, "handle it with the maestro-manager skill"), maestro-epic.cjs's "follow the maestro-manager skill's 'A manager that is closed' section", maestro-task-status.cjs's "the escalation command is in the maestro-manager skill", or the skill itself. Then change that wording, and the opening of the manager SKILL.md, so an event is handled with the skill already in context, re-invoked only when its text is no longer in context (after a compaction that dropped it, or in a new session). Script and skill text edits, tests, and a plugin.json patch bump.

## Acceptance criteria

- [ ] The trigger is named with evidence from the user's transcripts
- [ ] After the change, a manager run handling several events shows one load per session plus at most one per compaction (a user-run transcript check, reported)
- [ ] No rule of the channel or event handling is lost
- [ ] Tests that pin the changed text (manager-spawn-251-skill.test.ts, approval-guard-326.test.ts, others found) follow the rule

## Touched surfaces

- plugins/maestro/scripts/maestro-epic-channel.cjs (its MCP instructions; no mirror)
- plugins/maestro/scripts/maestro-epic.cjs, maestro-task-status.cjs (if a trigger) and their sources/mirrors
- plugins/maestro/skills/maestro-manager/SKILL.md (opening)
- apps/maestro/test/core
- plugins/maestro/.claude-plugin/plugin.json (version)
- shares maestro-manager SKILL.md with the Docker/host runtime task: parallel OK, whichever merges second merges main in and re-applies its edits, re-bumps and reruns refresh:runtime

## Blocked by

None — can start immediately
