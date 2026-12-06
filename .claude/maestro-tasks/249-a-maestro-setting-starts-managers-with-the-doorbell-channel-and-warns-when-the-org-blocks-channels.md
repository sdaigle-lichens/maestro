# A maestro setting starts managers with the doorbell channel and warns when the org blocks channels

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Epic manager-worker-messaging. Add a boolean setting in `.claude/maestro.json` (default off), shown on the desktop app's `/maestro` page as "Improve manager-worker communication with channels". When on: every manager launch Maestro makes itself (opening a closed manager, from task 245) adds `--dangerously-load-development-channels plugin:maestro@<marketplace>`, with the marketplace name read from the install, never guessed; the `/maestro` page shows the exact command to start a manager by hand. The manager skill keeps 247's delivery check whatever the setting says: the setting means the user wants the doorbell, never that it works. Start with two checks and record both results in EPIC.md before designing around them. (a) Can the app tell that the org's `channelsEnabled` policy blocks channels? On 2026-12-05 the user's login printed "blocked by org policy … set channelsEnabled: true in managed settings" even with the flag. Assumed, unverified: the policy may be cached in `~/.claude/policy-limits.json` in an unknown format; probe with a throwaway HOME only. If the app can read it, the page warns when the setting is on and channels are blocked. If not, the page shows the warning once a manager reports its channel as blocked, the report written by a command, never by hand. (b) The flag shows a confirmation dialog at every start. Can it be skipped or pre-accepted for a manager Maestro opens on its own in a herdr tab? If not, the page says that an auto-opened manager waits at that dialog until the user confirms it. Config slice, the app page (UI and the source of each displayed value as above), the launch code, the manager skill text, tests, generated libs and mirrors, and a plugin version bump.

## Acceptance criteria

- [ ] EPIC.md records the answers to both checks (reading the channels policy; skipping the start dialog)
- [ ] The setting is in maestro.json (default off) and toggles on the /maestro page
- [ ] With it on, a closed manager opened by Maestro starts with the channel flag; with it off, the launch command is unchanged
- [ ] The /maestro page shows the manual manager start command, and the blocked-channels warning from whichever source check (a) found
- [ ] Full suite green, parity test green, plugin version bumped (patch)

## Touched surfaces

- apps/maestro/src/core config slice and the /maestro page (maestro.tsx)
- apps/maestro/src/core/epics.ts and plugin-entries (manager launch command)
- plugins/maestro/skills/maestro-manager/SKILL.md (shared)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK, merge order: the closing-workers task, then this task, then 247; each later one rebases and bumps again

## Blocked by

None — can start immediately
