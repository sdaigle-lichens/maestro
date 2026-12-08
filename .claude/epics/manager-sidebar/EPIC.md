# Epic: manager-sidebar

## Goal

Answer every epic manager, across every project running in herdr, from the Maestro app

## Scope

Depends on epics: none.
Covers: a right-hand rail of manager avatars (initials, fixed colour, needs-you badge) across every
herdr workspace; a manager page with the conversation, the open question and a reply box; a
per-project `manager_plain_questions` setting enforced by a hook; answering approval and permission
menus from the page; easy wins in the reply box (`/` and `@` completion, file drop, drafts).
Out: managers not running in herdr; closed managers; image or clipboard attachments; chips inside
the text field.
Owns: the app-only herdr client module (rail task); the plain-question marker line (setting task);
this epic's only plugin version bump (setting task).
Expansion: now.

## Decisions

- **The app is a full herdr client** (user decision, review finding F4). herdr's agent skill
  (`herdr --skill`) tells AI agents outside a pane not to control herdr; herdr's public socket API
  docs (v0.9.5) say "Herdr exposes a local socket API for scripts and agents that need to inspect or
  control a running session". The app acts only on the user's clicks, always with explicit pane ids
  (never `--current` or focused-pane defaults), replies through `herdr agent prompt` (which rejects a
  blocked agent before sending input), parses herdr JSON tolerantly (no API stability promise for
  outside clients), and records the herdr version it was built against (0.9.5).
- **Managers are found by session id.** `herdr pane list` gives each Claude pane's session id
  (`agent_session.value`) and `cwd`; resolve `cwd` to its git root and match an epic's
  `manager.session_id` in `.claude/epics/*/state.json`. Fallback for any epic whose id does not
  match (old epics, a manager after `/clear`): pane title equals the recorded manager name.
- **Approval menus stay menus.** The human-review-gate hook signs a user approval only from an
  `AskUserQuestion` answer to a marked escalation question; a typed reply can never count as the
  user's approval. Plain-text mode never covers them; the app answers them by pressing the menu's
  keys (task 3), so the existing hook still signs the record.
- **Transcripts are read through the SDK** (`getSessionMessages` in `agent-sdk.ts`), never by walking
  `~/.claude/projects`.
- **Live checks are preconditions** the user runs on the host before a task is spawned; the manager
  records the result in the task (as task 217 did).
- Plan review: 12 findings (F1–F12), all agreed or settled by the user; no disputes left.
