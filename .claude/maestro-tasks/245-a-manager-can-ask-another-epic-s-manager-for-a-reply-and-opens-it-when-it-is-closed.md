# A manager can ask another epic's manager for a reply, and opens it when it is closed

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Epic manager-worker-messaging, part A (see .claude/epics/manager-worker-messaging/EPIC.md, Decisions of 2026-12-05). Code, tests, the desktop app's /maestro page, the published manager skill and a plugin version bump.

1. A cross-epic note can say it needs an answer: a `--needs-reply` flag on `maestro-epic.cjs note`, recorded on the note (its file header and its log entry) and shown wherever notes are listed (`show`, `reports`, `watch` lines). A note without the flag behaves exactly as today.
2. Two optional settings in `.claude/maestro.json`: `open_closed_managers` (`ask` | `auto` | `never`, absent means `ask`) and `open_closed_managers_always` (a list of epic slugs). Both are editable on the project's `/maestro` page in the desktop app, following the existing worker-runtime / approval settings section: choose the mode, see the list, remove an epic from it. Saving writes only these keys.
3. The epic records its manager's session id beside its name (set by `create` / `set-manager`, kept when the name changes), so a closed manager can be resumed. Assumed, unverified: the session id is available to those commands the same way the session name hook gets it; confirm before designing around it.
4. The opening flow, in the manager skill and a command that supports it: after a manager sends a `--needs-reply` note and the receiving epic's manager is not live (no `ListAgents` entry), the sender acts per the setting. `never`: nothing, the note waits. `ask`, or an epic not in the always-list: ask the user with options Yes / Yes, always for that epic / No; "always" adds the slug to `open_closed_managers_always` through a command (never a hand edit of maestro.json). `auto`, or an epic in the always-list: open without asking. Opening means a new herdr tab in the main checkout that resumes the recorded manager session (`claude --resume <session id>`), or, when no session id is recorded, starts a fresh `/maestro-manager <slug>` session under the recorded name. The opened manager resumes normally and handles everything waiting in its inbox, not only the note. Without herdr (or not inside herdr), print the command for the user, as worker spawning does. A plain note never opens anything.

The user's answer to the opening question is a choice about opening a session, not an approval of any commit, merge or push; nothing here changes the approval rules.

## Acceptance criteria

- [ ] `maestro-epic.cjs note --needs-reply` records the flag in the note file and log, and `show`, `reports` and `watch` mark the note as needing a reply; a note without the flag is listed as before
- [ ] `open_closed_managers` and `open_closed_managers_always` are read with `ask` / empty list as defaults, and an unknown mode is read as `ask`
- [ ] The /maestro page shows and saves the mode and lets the user remove an epic from the always-list; saving writes only those two keys
- [ ] `create` and `set-manager` record the manager's session id; `show` prints it
- [ ] A command opens (or prints the command to open) a closed epic manager: resume by recorded session id, else a fresh `/maestro-manager <slug>` session; it refuses when that manager is live
- [ ] A command adds an epic slug to `open_closed_managers_always`
- [ ] The maestro-manager skill documents when to open, the three modes, the Yes / always / No question, and that a plain note never opens a manager
- [ ] Generated `plugins/maestro/scripts/lib/*.cjs` rebuilt, mirrors refreshed, parity test green, full suite green, plugin version bumped

## Touched surfaces

- apps/maestro/src/core/epics.ts (notes, manager record, open command)
- apps/maestro/src/core/plugin-entries/maestro-epic.ts
- apps/maestro/src/core/config.ts, apps/maestro/src/core/types.ts
- apps/maestro/src/renderer/src/routes/maestro.tsx, apps/maestro/src/shared/ipc.ts, apps/maestro/src/main/ipc.ts
- plugins/maestro/skills/maestro-manager/SKILL.md (shared with the doorbell and retire-watch tasks)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- .claude/skills/maestro-architecture (developer docs, if the epic record changes)

## Blocked by

None — can start immediately
