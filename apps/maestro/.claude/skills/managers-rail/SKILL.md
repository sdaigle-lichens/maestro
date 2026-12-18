---
name: managers-rail
description: "The desktop app's managers rail: herdr-client.ts (the one herdr client), managers.ts (the pane-to-epic join, the needs-you badge, the Not running group, the start line), the main-side poll and seen record, and the renderer rail. Use when a manager avatar is missing, wrong or stale, a badge or unread dot is off, the Not running group or Copy start command misbehaves, or a herdr call is added."
metadata:
  type: concept-skill
  version: "1.0"
  last-update: 42196fb7dbbbde7a4774f98b429dc35024801075
---

# Managers rail

The desktop app's live view of epic managers. Every manager that herdr shows as a live Claude pane,
across **all** herdr workspaces, gets an avatar in a right-hand rail. Under the avatars, the **open**
project's closed managers are listed as "Not running", each with a "Copy start command" button. The app
only reads herdr and copies a line; it never launches a manager. Task `267`.

**Epic decision:** task-scope managers (`task:NNN`) are **not** in the rail. They are left out for now
(EPIC.md); a later ticket can add them.

## Files

| File | What it owns |
| --- | --- |
| `core/herdr-client.ts` | The app's one herdr client: `HerdrPort`, `nodeHerdr()`, `herdrOver()`, `parsePaneList()`. |
| `core/managers.ts` | The pure rules: key, initials, colour, git-root join, transcript facts, seen record, snapshot, Not running, start line. |
| `main/managers-rail.ts` | The app-wide poll, the cached snapshot, the transcript cache, the seen file, the IPC handlers' bodies. |
| `renderer/src/components/managers-rail.tsx` | The rail: avatars, tooltip, badges, herdr-absent state, Not running group. |
| `renderer/src/utils/managers-context.tsx` | `ManagersProvider`: subscribes to pushes, seeds once, wraps `markSeen` and `copyStartLine`. |
| `renderer/src/utils/managers.ts` | Pure renderer helpers: tooltip lines, start-line toasts, readable text on a colour. |
| `renderer/src/routes/manager.$key.tsx` | The placeholder manager page an avatar click opens; the next task fills it. |

The rail sits at the far right of the root layout (`__root.tsx`), beside the session pane.

## herdr-client.ts: the only herdr caller for this epic

- **Explicit pane ids only.** Every call names `w<id>:p<id>` (`HERDR_PANE_ID`). Never `--current`, never a
  focused-pane default: the app is not inside a pane, so "current" is whatever the user touched last. A
  bare word such as `focused`, `current` or `1` fails the regex and is refused before any process runs.
- **Argv, never a shell.** `execFile(bin, args)`, so a prompt's text cannot become syntax.
- **GUI PATH.** `herdr` is found with `resolveOnPath` from `claude-cli.ts`, the same way the `claude` CLI is,
  and run with `claudeChildPath`. A desktop launch does not inherit the login shell's PATH.
- **Tolerant parse.** `parsePaneList` accepts a bare array, `{panes}`, `{result: {panes}}` or `{result: [...]}`,
  and a notice line before the JSON. Unknown fields are ignored, a missing field is `null`, and a pane with no
  valid id is dropped. Anything unreadable is "unavailable", never a throw.
- **Errors are values.** Missing binary, timeout, non-zero exit or herdr's own `error` JSON all become
  `null` (reads) or `{ok: false, error}` (actions).
- **Calls:** `listPanes` (`pane list`), `readPane` (`agent read`), `promptAgent` (`agent prompt`, refused by
  herdr for a blocked agent), `sendKeys` (`agent send-keys`), `focusPane` (`agent focus`).
- **Isolation.** The module imports `child_process`, so it is on the reviewed list in
  `test/isolation.test.ts` (see [`claude-session-bridge`](../claude-session-bridge/SKILL.md)).
  `worker-delivery.ts` keeps its own `herdr pane run` / `pane close` on the plugin side and is unchanged.

## managers.ts: the join, the badge, the lists

**Identity.** A manager's key is `<main checkout root>#<slug>` (`managerKey`; a slug never holds `#`).
Initials come from the slug's first letters (`managerInitials`). Colour is FNV-1a over the key into a fixed
10-colour palette (`MANAGER_PALETTE`). **Reordering the palette recolours every manager.** Both are stable
across restarts for the same project and epic.

**The join** (`joinPanes`, per main checkout):

1. Pane `cwd` → nearest `.git` (`gitRootOf`) → main checkout (`mainCheckoutRoot`) → `.claude/epics/*/state.json`.
   A subfolder of the repository still resolves.
2. **By id:** the pane whose Claude session id equals the epic's `manager.session_id`.
3. **By title, for epics no pane matched by id:** the pane whose title equals `manager.name`. Set
   `rerunSetManager` only when that pane has a session id that differs from the recorded one, so the avatar
   can say to re-run set-manager. A manager after `/clear` is shown, not dropped.

| Trap | Why it bites |
| --- | --- |
| Joining by cwd alone | A worktree or a subfolder maps to the wrong checkout unless the git root is found first. |
| Matching the same pane twice | `used` stops one pane from standing for two epics. |

**State.** `agent_status`: `working` → working, `blocked` → blocked, anything else → waiting.

**Badge and dot.** `needsYou = blocked || openQuestion`. `openQuestion` is true when the newest manager text
containing `MANAGER_QUESTION_MARKER` comes after the last user reply. `unread` is the smaller dot: not
`needsYou`, a newest manager message exists, and its id differs from the seen record's. An ordinary status
message therefore shows only the dot.

- **Manager text** is an assistant message with text, not from a subagent (`isManagerText`).
- **A user reply** is typed text from the person (`isUserReply`): not a tool result, not a subagent, not a
  `[manager message]` line the app or a worker typed, and not text that opens with a tag.
- **Message id** is the message's `uuid`, else its position (`#<index>`).

**Transcripts.** Read through the injected `readMessages`, which is `readStoredMessages` in `agent-sdk.ts`
(the SDK's `getSessionMessages`). Tried in the pane's `cwd`, then the main checkout. **Never walk
`~/.claude/projects`**; `agent-sdk.ts` is the only SDK importer.

**Seen record.** `markSeen` writes `managers-seen.json` in the app's userData folder as
`{ <key>: { at, lastMessageId } }`, atomically (temp file, then rename). `readSeen` is tolerant: missing or
malformed reads as empty, and a malformed entry is dropped. It survives a restart.

**Not running** (`closedManagers`, the open project only, no herdr needed). An epic is listed when:

- it has at least one task in the task tracker whose status is not `done`;
- its manager is not live by `isManagerSessionLive`;
- no avatar already stands for its key.

A manager live **outside** herdr therefore has no avatar and is also not listed: the app never offers a second
session of a live manager.

**The start line** (`startLine`, computed at click time). It calls `openManagerPlan()` from `epics.ts`, the same
function behind `maestro-epic.cjs open-manager`, and never builds the command or the channel flag itself:

| Case | Result |
| --- | --- |
| Manager live | `reason: "live"`, nothing copied, the UI says it is already running. |
| Normal | Copies `cd <launchFrom> && <command>`, both shell-quoted via `shellQuoteAlways`. |
| `channels: "unknown-marketplace"` | Copied without the flag, with the reason. |
| `channels: "on"` | Adds `CHANNEL_DIALOG_NOTICE`: Claude Code asks to confirm the flag at every start. |
| `channelsBlocked` set | Adds that a manager reported the channel as blocked by policy. |

Because the plan is computed at click time, a setting changed or a manager started since the list was drawn
counts. `epics.ts` and `manager-channels.ts` are read only here.

## main/managers-rail.ts: poll, cache, seen file

- **One app-wide poll**, not one per window: `MANAGERS_POLL_MS = 5000`. `startManagersPoller` takes a getter
  for the open project root and reads it at each poll.
- **One in-flight poll.** Concurrent `refreshManagers()` calls share it.
- **Push only on change.** `publish` compares the JSON text and sends `managers:changed` to every window only
  when it differs.
- **Survives a project switch.** The snapshot is main-owned and is **not** retargeted on `project:changed`,
  the same counter-instance as the worktree log tabs (see [`electron-shell-invariants`](../electron-shell-invariants/SKILL.md)).
  Only `notRunning` follows the open project, because the getter is read each poll.
- **Transcript throttle.** `TRANSCRIPT_MAX_AGE_MS = 30_000`. A cached transcript fact is reused while the
  pane's session id, status and title are unchanged and the entry is younger than 30 s (`267` q002). Entries
  for keys with no avatar are pruned.
- **Handlers.** `managers:copyStartLine` acts only on a key in the cached `notRunning` list and writes the
  clipboard here. `managers:markSeen` acts only on a cached avatar key, records its newest message, and pushes
  the snapshot with the dot cleared. Unknown keys change nothing.
- **IPC:** `managers:snapshot`, `managers:copyStartLine`, `managers:markSeen` and the event `managers:changed`.

## The renderer rail

- `ManagersProvider` subscribes to `onChanged` **before** seeding from `snapshot()`. A push that lands first is
  newer, so the seed does not overwrite it.
- Calls go through `callMain()` (see [`electron-shell-invariants`](../electron-shell-invariants/SKILL.md)).
- **Avatar:** initials on the fixed colour; tooltip with epic and project; state dot; the big needs-you
  badge or the small unread dot; the re-run set-manager hint. Click calls `markSeen` and navigates to the
  placeholder `/manager/$key`.
- **herdr absent** (`herdr: "unavailable"`): one "herdr isn't running" state replaces the avatars. The Not
  running group still shows, because it needs no herdr.
- **Copy start command:** calls `copyStartLine`; the toasts come from `startLineToasts`. The app copies only.

## Things that bite

- **Adding a herdr call** means adding it to `HerdrPort` and `herdrOver`, with an explicit pane id and
  the same tolerant parse. Do not call `herdr` from anywhere else in the app.
- **Adding a field to the snapshot** means changing the `ManagersSnapshot` type in `contracts.ts`; the push and the seed share it.
- **Building the start command again** in the rail, the poll or a test fixture is the failure this design
  forbids. Call `startLine` or `openManagerPlan`.
- **Reordering `MANAGER_PALETTE`** or changing the hash recolours every manager. The fixed-key colour test in `managers.test.ts` pins it.

## Tests

- `test/core/herdr-client.test.ts`: `parsePaneList` tolerance, explicit pane ids (no focused or current pane), refused session ids, and the argv each `herdrOver` call sends.
- `test/core/managers.test.ts`: listing across projects, subfolder and linked-worktree cwds, the id join and the title fallback with `rerunSetManager`, initials and colour. Runs over tmp dirs and a fake herdr port; no live herdr.
- `test/renderer/managers-rail-267.test.ts`: `readableTextOn`, `avatarTooltipLines` and `startLineToasts`.
