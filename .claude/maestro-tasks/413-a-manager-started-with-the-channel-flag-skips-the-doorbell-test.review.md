# 413 — direction brief (manager review, round 1)

## Goal
`watch_epic` sends no doorbell test event when the channel flag is ON, no `channel-blocked` record exists, and this is the first call for the scope in this server run. The manager then arms neither the 30 s timer nor `watch` and ends its turn. These cases still send the test and ask for the timed proof: a recorded block, flag UNKNOWN, or a repeated call (the recovery path). Flag OFF keeps the launch command and the fallback `watch`.

## Deviations
- None from the ticket's table.
- Testing aid: `MAESTRO_CHANNEL_FLAG` can now also force `unknown`, not only `on` or `off`.

## Decisions
- The block record is read from the main checkout: the project root is mapped to the main checkout first. A missing, unreadable or malformed record counts as no block.
- "Already watched" is kept per scope, in memory, for one server run. A relaunch starts again with a first call.
- Manager skill: the core's event-table row "take `Channel flag: ON` as proof" now reads "go against `watch_epic`'s result". `references/opening.md` follows the server's result and keeps recording a block only on the startup notice or the user's word. The core got shorter.
- `watch` end line: "If the doorbell works in this session (watch_epic took it as working, or its test event arrived), do not re-arm."
- Plugin patch bump: 0.16.164 to 0.16.165.

## Touches
- Code and generated: plugins/maestro/scripts/maestro-epic-channel.cjs; apps/maestro/src/core/epics.ts; plugins/maestro/scripts/lib/maestro-epic.cjs (regenerated); plugins/maestro/.claude-plugin/plugin.json.
- Manager skill: SKILL.md and references/opening.md.
- Tests: epic-doorbell-246 (adds the five cases plus a malformed record and a relaunch, against the real server), epic-doorbell-247 and epics-cli (updated to the new rule; nothing deleted).
- Developer skills: maestro-architecture/sub-concepts/epics-and-workers.md (table and accepted risk), task-queue/sub-concepts/docker-workers.md.

## Sibling impact
- Overlaps 412 on the manager skill, the channel server, epics.ts and plugin.json. 412 is merged into this branch's base.
- The `.claude/scripts` mirrors need `pnpm refresh:runtime` on the host at landing. Until then the parity test fails on that copy.

## Questions
- None.
