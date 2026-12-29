# Epic: manager-sidebar

## Goal

Answer every epic manager, across every project running in herdr, from the Maestro app

## Scope

Depends on epics: none.
Covers: a right-hand rail of manager avatars (initials, fixed colour, needs-you badge) across every
herdr workspace; a manager page with the conversation, the open question and a reply box; a
per-project `manager_plain_questions` setting enforced by a hook; answering approval and permission
menus from the page; easy wins in the reply box (`/` and `@` completion, file drop, drafts); a
"Copy start command" button for the open project's closed managers (task 267). Added 2026-12-18 from
the user's first use: a marked question's numbered options picked with the arrow keys (362) and
updates within about a second from herdr events instead of the 5 s poll (363). Added 2026-12-29:
live manager sessions with no epic, in the rail and on the manager page (435).
Out: managers not running in herdr; anything else for closed managers (the app never launches one);
image or clipboard attachments; chips inside the text field.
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
- **Closed managers get a copied start command** (user decision, 2026-12-12; they were out of scope
  before). Task 267 reuses `openManagerPlan()`, which adds the channel flag when `manager_channels`
  is on. The app copies the command and never launches it.
- **Testing depth: simple tests only** (user decision, 2026-12-17). This epic is nice-to-have; tests
  are there so it does not break easily, not to prove it end to end.
  - Unit tests through each module's interface: the herdr module with a fake herdr, the recogniser
    with recorded screen snapshots and transcript entries, the copy-command builder, the reply
    refusal rule, the completion reader.
  - No end-to-end tests: no Electron or Playwright run, no live herdr, no real Claude session. The
    fake herdr is the accepted interface for this epic; the test step never swaps in the real binary.
  - UI components get at most a light test of their key states (empty, waiting, blocked), or none.
  - Tests stay cheap: no complex new setup (no new test framework, fixture service, container or
    long wait), reuse the existing helpers, and add only seconds to `just test` where possible.
  - A criterion that needs a live manager (a reply reaching a pane, an approval recorded by the hook,
    two projects in herdr) is checked by hand at acceptance, not automated.
  - The live preconditions of 269 and 270 stay: they are one-time feasibility checks, not tests.
- **Managers with no epic are in scope** (user, 2026-12-29; replaces the 2026-12-18 decision, review
  m002, that left task-scope managers out). One avatar per live session, keyed by session id, never by
  task; an epic match wins; lone tasks are display data only. Closed ones are not listed under "Not
  running". Plugin code unchanged. Plan review F1-F8 all agreed, none disputed. Accepted limits: a
  manager with no task is missing after `/clear` until it runs `/maestro-manager` again, and its
  question menus are answered in herdr.
- 362 picked-option reply format: see EPIC-decisions.md.
- 414 sending while the manager works: see EPIC-decisions.md.
- Plan review: 12 findings (F1–F12), all agreed or settled by the user; no disputes left.
- 271 worker clean-up (the manager now runs it itself): see EPIC-decisions.md.

## Merge plan

Base branch for every task: `main` (origin/HEAD). Workers never bump `plugins/maestro/.claude-plugin/plugin.json`
except task 266, which owns this epic's only plugin bump; if another epic's plugin task merged first, 266
rebases, rebuilds the libs (`just plugin-libs`, `pnpm refresh:runtime`) and re-bumps.

| Order | Task | Base | Shared surfaces with siblings |
| --- | --- | --- | --- |
| 9 | 434 question as a normal chat message, options above the reply box | main | manager page route, utils/manager-page.ts, managers-rail skill (with 435); renderer only, no plugin bump |
| 10 | 435 managers with no epic: avatar and manager page | main, rebases after 434 merges | same three files as 434; guarded core/manager-page.ts (cold review); no plugin bump |
| 11 | 436 open question stays correct; never type into an open menu | main, after 435 (merged 4f031322) | guarded core/manager-page.ts and core/manager-menu.ts (cold review); no plugin bump; samples: .claude/maestro-tasks/notes/436-samples.json |

Cleanup hold (asked by maestro-mgr-9fd8e550, 2026-12-29): the first task launched on plugin 0.16.183 or later keeps, after its
merge, its worktree, session log, kept conversation and handoff files (.consumed/ included). Tell that manager and the session
"Maestro worker context bloat"; clean up once the latter says it is done measuring. 436 launched on 0.16.182: not concerned.

436 decision (user, 2026-12-29): free text typed into a menu closes an open question; a listed option never does.
Also (user, 2026-12-29, after the captured replay): the app remembers the newest question per session, because
`getSessionMessages` briefly returns an older view after a channel event; an older view never closes or reopens one.

434 decisions (user, 2026-12-29): info style, not amber; options leave the chat message only while the
question is open, and return once it is answered.

Merged rows (266 to 270, 362, 363, 414): see EPIC-decisions.md.
