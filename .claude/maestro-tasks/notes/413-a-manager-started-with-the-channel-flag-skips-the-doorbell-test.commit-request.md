# 413 — commit request

Branch task-413, on top of 549fc7ab126d22eb46c16ae64b8ef05774ba5010. Nothing is committed yet: this asks to commit the working tree below.

## Proposed commit message

```
feat(maestro): skip the doorbell test for a manager started with the channel flag (413)

watch_epic sends no test event when the channel flag is ON, no
channel-blocked record exists in the main checkout, and the call is the
first for the scope in this server run; the manager then arms no timer
and no watch. A recorded block, an UNKNOWN flag or a repeated call still
sends the test and asks for the timed proof; flag OFF keeps the launch
command and the watch fallback. Manager skill, server texts, the watch
end line and the developer skills follow the new rule and state the
accepted risk. Plugin libs regenerated and runtime refreshed; plugin
0.16.164 -> 0.16.165.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Files (15, all the task's own; staged by path)

```
M .claude/agent-forks.json
 M .claude/maestro.json
 M .claude/scripts/lib/maestro-epic.cjs
 M .claude/skills/maestro-architecture/SKILL.md
 M .claude/skills/maestro-architecture/sub-concepts/epics-and-workers.md
 M .claude/skills/task-queue/sub-concepts/docker-workers.md
 M apps/maestro/src/core/epics.ts
 M apps/maestro/test/core/epic-doorbell-246.test.ts
 M apps/maestro/test/core/epic-doorbell-247.test.ts
 M apps/maestro/test/core/epics-cli.test.ts
 M plugins/maestro/.claude-plugin/plugin.json
 M plugins/maestro/scripts/lib/maestro-epic.cjs
 M plugins/maestro/scripts/maestro-epic-channel.cjs
 M plugins/maestro/skills/maestro-manager/SKILL.md
 M plugins/maestro/skills/maestro-manager/references/opening.md
```

The three `.claude/agent-forks.json`, `.claude/maestro.json` and `.claude/scripts/lib/maestro-epic.cjs` changes come from the host's `pnpm refresh:runtime`: version stamps and the mirror.

## Verified on this working tree

- `just typecheck`: pass
- 8 affected vitest files: 144/144 pass
- `parity.test.ts`: 44/44 pass, after the host refresh
- Reviewer: SUCCESS in round 2. Cold review: SUCCESS.
- Full verification left to the landing (the `tested` run in the merge turn).

## Escalation note

The branch changes `.claude/skills/**` and `.claude/maestro.json`, files the host runs, so the merge needs the user's recorded answer.
