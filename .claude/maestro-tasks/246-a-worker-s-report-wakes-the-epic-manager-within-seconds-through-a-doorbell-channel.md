# A worker's report wakes the epic manager within seconds through a doorbell channel

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Epic manager-worker-messaging, part B. Do not start until EPIC.md records the result of the doorbell timing test (a test channel ringing a session idle for 35 and 65 minutes, run 2026-12-05); if the test showed a long-idle session is NOT woken promptly, stop and tell the manager instead of building this.

A small stdio MCP server shipped in the maestro plugin (plugin `.mcp.json`), declaring the `claude/channel` capability, modeled on the design-studio plugin's channel server. Once the manager session tells it which epic it manages (a tool call when opening the epic, or the epic it finds recorded for that session), it watches that epic's inbox (reusing the existing announcement logic behind `maestro-epic.cjs watch`) every few seconds and sends one channel event per new unacknowledged report, note or manager review request. An event carries only ids and the file path, never report text, and the server never declares the permission-relay capability. The tool's result also lists what is already waiting.

The server cannot detect whether the session was started with the channel flag (Claude Code sends the same initialize request either way; verified 2026-12-05), so the manager skill must check it: it tells the user the exact launch command with `--dangerously-load-development-channels plugin:maestro@<marketplace>` when the flag is missing, and keeps the current `watch` arming as the fallback until the retire task lands. Check during design, unverified: whether that flag accepts two entries at once (maestro and design-studio) and whether the watch tool runs without a permission prompt in auto mode (if not, the installer writes an allow rule). Code, tests, skill text and a plugin version bump.

## Acceptance criteria

- [ ] The plugin ships a channel MCP server; a session started with the channel flag receives one event per new unacknowledged inbox entry of its epic, with ids and the file path only
- [ ] An entry acknowledged before the server sees it is never announced; a server restart announces each unacknowledged entry once
- [ ] The manager skill detects a session started without the channel flag and gives the user the exact launch command, keeping the watch fallback meanwhile
- [ ] Tests cover the server's events over stdio (as design-studio's channel test does)
- [ ] Generated libs rebuilt, mirrors refreshed, parity test green, full suite green, plugin version bumped

## Touched surfaces

- plugins/maestro/.mcp.json (new) and a new channel server script under plugins/maestro/
- apps/maestro/src/core/epics.ts (inbox announcements, read only unless reused through a new export)
- plugins/maestro/skills/maestro-manager/SKILL.md (shared; merge order: after the reply/open task)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- installer allow rules, if the tool needs one

## Blocked by

- `245-a-manager-can-ask-another-epic-s-manager-for-a-reply-and-opens-it-when-it-is-closed.md`
