# The manager no longer arms a background watch once the doorbell is proven

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

> **Parked (corrected 2026-12-12): do not spawn this task yet, even when `ready` lists it.** The doorbell
> has never woken a real manager, because its events were malformed (task 296), not because of an
> organization policy: the "blocked by org policy" line quoted below came from the user's WORK computer
> only. Start it only when all three hold: 296 is merged, 296's live check passed, and a real epic run
> where the doorbell woke the manager is recorded in EPIC.md.
>
> A `channel-blocked` record does not prove an organization block: the manager skill tells a manager to
> file one whenever the doorbell stays silent, and 296's bug caused a false one. Correct that rule in the
> skill here, so a silent doorbell alone is not recorded as an organization block.
>
> Since this ticket was written, task 249 added the org-block
> detection (`manager-channels.ts`: managed-settings `channelsEnabled` plus the `channel-blocked`
> report a manager files when it sees the notice). Build the "doorbell actually delivers" check on
> 249's signal; add the test-event check suggested below only if 249's signal can report ON for a
> session that receives nothing, and say which.

Epic manager-worker-messaging. Only after the doorbell has run for real on at least one epic with Docker workers and woke the manager promptly (record that in EPIC.md first). Remove the manager skill's Monitor / background `watch` arming and its re-arm rules, and any mention of the user-started inbox-ping workaround, making the doorbell the one wake-up for every worker kind. Decide, from that real use, whether host workers keep `SendMessage` as a second report path or use the inbox only, and record the decision in EPIC.md. Keep `maestro-epic.cjs watch` itself as a manual command unless nothing uses it. Skill text, any code the removal makes dead, tests, and a plugin version bump.

The watch is retired only for a session whose doorbell actually delivers. A session where it does not keeps arming the watch exactly as today. That covers a session started without the channel flag, and also one started with the flag that the org's policy blocks. On 2026-12-05 the user's own login printed "blocked by org policy … Inbound messages will be silently dropped … set channelsEnabled: true in managed settings", even with the flag present. So the current flag check (reading the parent `claude` command line) is not enough: it reports ON in exactly that case. Suggested check: when the manager calls `watch_epic`, the server sends one test channel event, and the doorbell counts as on only if that event reaches the manager. This is assumed, unverified: confirm a blocked session really receives nothing before designing around it.

## Acceptance criteria

- [ ] The manager skill no longer tells the manager to arm or re-arm Monitor / watch, and names the doorbell as the wake-up
- [ ] A manager whose doorbell does not deliver (no flag, or blocked by org policy) still arms and re-arms the watch, and says why; the flag on the command line alone never counts as on
- [ ] The host-worker SendMessage decision is recorded in EPIC.md and reflected in the worker-facing report messages
- [ ] Full suite green, parity test green, plugin version bumped

## Touched surfaces

- plugins/maestro/skills/maestro-manager/SKILL.md (shared; merge order: after the doorbell task)
- apps/maestro/src/core/epics.ts (report messages, if SendMessage changes)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)

## Blocked by

- `246-a-worker-s-report-wakes-the-epic-manager-within-seconds-through-a-doorbell-channel.md` (merged)
- `296-the-epic-doorbell-s-events-are-valid-json-rpc-messages-so-claude-code-delivers-them-and-the-manager-wakes-up.md` (its merge alone is not enough: see the Parked note)
