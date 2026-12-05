# The manager no longer arms a background watch once the doorbell is proven

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Epic manager-worker-messaging. Only after the doorbell has run for real on at least one epic with Docker workers and woke the manager promptly (record that in EPIC.md first). Remove the manager skill's Monitor / background `watch` arming and its re-arm rules, and any mention of the user-started inbox-ping workaround, making the doorbell the one wake-up for every worker kind. Decide, from that real use, whether host workers keep `SendMessage` as a second report path or use the inbox only, and record the decision in EPIC.md. Keep `maestro-epic.cjs watch` itself as a manual command unless nothing uses it. Skill text, any code the removal makes dead, tests, and a plugin version bump.

## Acceptance criteria

- [ ] The manager skill no longer tells the manager to arm or re-arm Monitor / watch, and names the doorbell as the wake-up
- [ ] The host-worker SendMessage decision is recorded in EPIC.md and reflected in the worker-facing report messages
- [ ] Full suite green, parity test green, plugin version bumped

## Touched surfaces

- plugins/maestro/skills/maestro-manager/SKILL.md (shared; merge order: after the doorbell task)
- apps/maestro/src/core/epics.ts (report messages, if SendMessage changes)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)

## Blocked by

- `246-a-worker-s-report-wakes-the-epic-manager-within-seconds-through-a-doorbell-channel.md`
