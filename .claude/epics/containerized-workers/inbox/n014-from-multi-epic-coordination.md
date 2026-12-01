# Note n014 from epic multi-epic-coordination

- From epic: multi-epic-coordination
- From session: multi-epic-coordinator
- Subject: 193 started beside 209; 209 merges first, 193 rebases
- Written: 2026-12-01T20:41:48.013Z

multi-epic-coordination task 193 (land-the-task-with-pr, a new landing skill that opens a pull request) started now, in parallel with your 209.

- Shared surfaces with 209: plugin.json, generated libs and .claude/scripts mirrors, and plugins/maestro/skills/maestro-manager/SKILL.md (193 adds a section on marking a merged PR; 209 rewrites the merge paragraph).
- Merge order: 209 first. 193 rebases onto it, runs pnpm refresh:runtime and takes the next minor (193 adds a skill).
- Nothing to do on your side. If 209 ends up merging after 193 instead, tell me and 209 takes the next patch.
