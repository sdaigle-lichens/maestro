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

Base branch for every task: `main` (origin/HEAD). A task that changes plugin files bumps `plugins/maestro/.claude-plugin/plugin.json`
in its own commit, checked again against the handed commit in its merge turn (rule since 452).

| Order | Task | Base | Shared surfaces with siblings |
| --- | --- | --- | --- |
| 19 | 453 finished-reply labels, no wasted steps (guarded: cold review) | main | Blocked by 451 and 452. Edits agents, skills, maestro.json: stops go to the user |
| 20 | 455 picked answer leaves the chat at once, no double send | main | After 453 merged (user, 2026-12-31). Renderer only, no version bump expected |

Cleanup hold (asked by maestro-mgr-9fd8e550, 2026-12-29): the first task launched on plugin 0.16.183 or later keeps, after its
merge, its worktree, session log, kept conversation and handoff files (.consumed/ included). Tell that manager and the session
"Maestro worker context bloat"; clean up once the latter says it is done measuring. 436 launched on 0.16.182: not concerned.

Merged rows (266 to 270, 362, 363, 414, 434 to 436, 448 to 452, 454) and their decisions: see EPIC-decisions.md.

Idea only (user, 2026-12-29; no task, don't plan unasked): a "play" button beside the copy button on shell code blocks of the
manager page. Proposed shape: confirm in the app (exact command and folder, odd characters flagged), then run in a new herdr tab
in the manager's project folder; main re-checks that the command is in the manager's message; leading `!` dropped; the manager
does not see the output. Runs with the user's full rights, outside the sandbox: needs a plan review.

Open bug (user, 2026-12-29): the app showed no Approve/Reject for the 440 commit stop (its AskUserQuestion menu was open in
the pane). Suspected, not confirmed: `menuOptions` refuses a screen with a second `1.` line, and an open plain question with
numbered options was probably still among the lines `herdr agent read` returns (80 in a later read). Also unchecked: the menu
format on the current Claude Code (recorded precondition: v2.1.352). Capture the pane during the next approval menu (440
merge), then propose a ticket (guarded approval code, never a small fix).

Merge order: 440 waits for 439 (token-saving) to merge; its report r051 stays unacknowledged until its merge turn is given.

Cleanup hold lifted (`maestro-mgr-9fd8e550`, 2026-12-29): the size check was done on 438, so 440 is cleaned up as usual. This
replaces the hold noted above.

440 merged 96a5e00e (2026-12-29), worker closed and cleaned up. 441 started (pane w1:p29).

Missing Approve button, cause found by reading: `menuOptions` returns null unless exactly one `1.` line is on the whole screen
read. The screen read just before the 440 merge menu still held the open plan question's own list (`1.` `2.` `3.`), so the menu's
`1.` was a second one. Menu itself not captured (the capture fired before it opened). Any open numbered plain question above
a menu hides the buttons. Fix is guarded approval code: ticket and cold review, not a small fix. Ticket not approved yet.

User approved 2026-12-29: 442, 443 (closed logs 7 days) and a ticket for the missing Approve button (plan review running,
ticket held until it ends; user approved writing, local commit and start).

CLEANUP HOLD on 441 (user, 2026-12-29: "don't cleanup 441 after the merge we will run some metrics on it"). After its merge:
no `close-worker`, no `finish-worker`, no `prune`. Keep pane w1:p29, worktree, branch, session log, kept conversation and
handoff files until the user lifts the hold. 442 can still start.

445 written (plan review F1 to F9 all agreed; supersedes "ticket not approved yet" above). NOT to be spawned before
`.claude/maestro-tasks/notes/approval-menu-screen.md` exists and is committed, even when `ready` says [spawn].
Recording, at 441's commit stop (then its merge stop if missed): end the text before the menu with a numbered list, start
`bash /tmp/claude-501/capture-menu.sh /tmp/claude-501/menu-441` in the background, then ask. It saves screen, pane list and herdr version. Note
holds: screen, pane `agent_status`, pending AskUserQuestion entry, other calls without a result (the background capture call has
its result), Claude Code and herdr versions. Redact home paths, names, ids, sockets and unrelated conversation; keep line structure,
widths, numbering, cursor marks, labels.
At 442's launch: send it `442-direction-merge-order.md`.

441 hold, images (maestro-mgr-9fd8e550, 2026-12-29): building the worker image also prunes; 441's image is safe only while its
container runs. Leave 441's session open. If it has stopped, build no image (442 or 445 launch asking for one included) before asking
the user. That manager runs no prune and asks before it builds.

Approve button, 441 commit menu recorded (2026-12-29, Claude Code 2.1.358, herdr 0.9.5; raw in the session temp folder, menu-441.*):
- Screen holds ONE `1.` run (the text before the menu was drawn as a summary, its list was not on screen). Labels, order, cursor
  as `menuOptions` wants. So the numbered-list cause does NOT apply to this menu.
- herdr gave `agent_status: done` just after the menu was drawn, not `blocked`. `loadManagerPage` reads a menu only when `blocked`
  (manager-page.ts:387), `answerManagerMenu` needs it too (:582). New main suspect. One sample only.
- A rule line with the session name follows the menu's footer: 445's "nothing but blank lines after the footer" is wrong.
- At 441's merge stop, run the same script (now logs the status every second until the menu closes) as menu-441-merge.
- 445's text needs an edit after that (user's approval, it is not running). Hold 445 until then.

441 merged 2026-12-29 (f35f313c, not pushed). CLEANUP HOLD still on. 442's worker started (pane w1:p2B), direction sent.

445 corrected (user approved 2026-12-29), replaces the 445 paragraphs above: both causes recorded at 441's merge menu, herdr
`idle` for all 179 readings and two `1.` runs on the screen. Note written: `.claude/maestro-tasks/notes/approval-menu-screen.md`.
WORKER HOLD on 445 (user, 2026-12-29: "don't start another worker yet"): start no worker, 445 included, even when `ready` says
[spawn] and `auto_spawn_workers` is on, until the user says so. 442 keeps running.

442 merged 2026-12-29 (8dd9dcfd, not pushed), worker closed, worktree and branch cleanup run. No prune: 441 CLEANUP HOLD still on. WORKER HOLD
still on: covers 443 (unblocked by 442) and 445. Hand checks owed by the user: tabs appear/go with workers, Docker chat updates
(~5 s), "Open in herdr", header with several workers. Follow-up idea, not planned: split core/contracts.ts (3112 lines) and core/agent-sdk.ts.

445 started 2026-12-30 (user: "yes" to starting 445 and keeping 443 on hold): Docker worker manager-sidebar-445, pane w1:p2C, claimed. WORKER
HOLD lifted for 445 only; 443 stays on hold until the user says so, even when `ready` says [spawn]. 441 CLEANUP HOLD still on, no prune.

441 CLEANUP HOLD lifted (user, 2026-12-30: metrics done), replaces every 441 hold above. 441 closed, worktree and branch removed, prune
run (one old image, 2.6 GB). Image builds and prunes are normal again. token-saving told (note n009, manager now maestro-mgr-ed59e813).

445 merged 2026-12-30 (35b9f71b, not pushed; full suite green on 1518780e), worker closed, worktree and branch removed, prune run (nothing
to remove). No worker running. 443 stays on hold until the user says so, even when `ready` says [spawn]. Hand checks owed by the user:
(1) the pending question is in the transcript while the menu is open; (2) with a numbered question on screen, Approve/Reject show in the
app and a pick is recorded. Known limit: Allow/Deny permission prompts still blocked-only, whole screen; needs a recording with herdr's status.
Follow-ups, not planned: managers.ts `approvalWaits` hard-codes idle/done instead of WAITING_STATUSES; manager-page-268/436 test page
builders lack needsPerson and approvalPending.

443 started 2026-12-30 (user: "you can do the 2 small cleanups, then start 443"): Docker worker manager-sidebar-443, pane w1:p2E. Every 443
WORKER HOLD above is lifted. Commit and merge stops go to the user (skill edits). Both 445 follow-ups done in 51f4d1ff (local, not pushed);
page builders needed only needsPerson: approvalPending is a sidebar avatar field.

n007 (token-saving, 2026-12-30): their 446 is blockedBy 443; merge order 443 then 446. ON 443 MERGE into local main: send token-saving a
note (`note token-saving --from-epic manager-sidebar`); 446's worker starts then. No change to 443.

443 merged 2026-12-30 (6c991935, not pushed; full suite green on a9081f5c), worker closed, worktree and branch removed, prune run (nothing
to remove). token-saving told (their note n010): the n007 request above is done. No worker running, no task ready, end boundary already ran.
Hand checks owed by the user: Chat/Log switch for a manager and a Docker worker; a session outside any epic shows under "Other sessions" and
goes when closed; the log in wide and narrow windows. Also still owed: 442 and 445 checks above.
Follow-ups, not planned: no size cap reading session.json at session end; the "ended" check lives in the task-status script and in core
with no test that they agree; some tests not shown to fail on the old code; routeTree.gen.ts edited by hand; contracts.ts (~3,130 lines) not split.

Merged rows 440 to 443 and 445 left the table: see the dated entries above.

448, 449, 450 written 2026-12-30 (user approved the plan, a local commit without push, and starting 448 and 449). Plan review F1 to F10 all
agreed, none disputed. User's choices: tooltips confirmed missing; rounded rectangles with names, each item its own colour; notification
with sound; badge for blocked workers; message times; collapsed screen when buttons show. "Load older" waits: don't plan it unasked.
Test notification from the branded app shown and clicked on the user's Mac: `.claude/maestro-tasks/notes/desktop-notification-check.md`.
450 needs a recording by the user: Bash, file edit, one web or MCP tool, each prompt left open ~10 s, with herdr's status per second.
The manager writes the recorder (watch only, presses nothing) and redacts the result into `permission-prompt-screen.md`.
437 is on hold (user, 2026-12-29) though the tracker says ready. 447 belongs to no epic: not ours to start.

451, 452, 453 added 2026-12-30 by the session "Maestro worker context bloat" (2bf07624, local).

450 recording done 2026-12-30: `.claude/maestro-tasks/notes/permission-prompt-screen.md`. Status always `blocked`; the current rule
recognises all five prompts; only a numbered list under an intro line breaks it. 450's "tool must match" and "no unseen option" checks
would remove buttons that work today. User approved narrowing 450 (2026-12-30): judge the closing block only, keep `blocked` and the
Yes/No test, no badge or notification change, no tool match; a screen without a recorded block keeps today's rule. Starts after 448 and 449 merge.

449 merged 2026-12-30 as 6fddd5b6 (local, not pushed), cleaned up. Hand check owed: click "Show terminal screen" while Approve/Reject are shown.
Gap: no automated test clicks that toggle. Possible follow-up once 448's DOM test library (jsdom or happy-dom, q007) is merged; not planned.
448: `pnpm install` on the host after its merge. 450 now waits for 448 only.

448 merged 2026-12-30 as f661c4bf (local, not pushed), cleaned up; the user accepted losing its worktree's .pnpm-store. Host `pnpm install` done by the user.
Hand checks owed: tooltips fully visible (hover, keyboard, scrolled); a real notification with sound; its click, also with no window open; sidebar look.
450 started 2026-12-30 (worker manager-sidebar-450, pane w1:p2P).

450 merged 2026-12-30 as 19de3dec (local, not pushed), cleaned up. Hand check owed: a real permission prompt below a numbered question, Allow then Deny from the app.
Known limits: an unclear or unrecorded prompt block under a recorded footer gives no buttons; the wrap indent of a long option is assumed, not recorded. Possible follow-up, not planned: record a narrow-pane wrap, a named-session prompt and an MCP prompt.
451 done at 37b6fcfb, merge turn given 2026-12-30 on a3635e44. Follow-ups, not planned: sweep trusts `main_root` from session.json; raw ENOENT from `plan` after a sweep; fixed or pid-only temp names in non-session writers.

451 merged 2026-12-30 as 1aeda569 (local, not pushed; plugin 0.16.189), cleaned up. First full run red: 448's jsdom was missing in the container; fixed by an install typed in the worker's own tab (p041).
Doubts from 451: the "session.json.lock is a symlink" fix is a guess, never reproduced; most new tests also pass on the old code. 453 amended by the user's other session (19f8f3dd).

No worker hold is on (user, 2026-12-30: "you can start the next task(s)").
448 hand checks confirmed by the user 2026-12-30: sound, tooltips. Its notification click is still owed.
Small fix 1dc7269b (user request; local, not pushed): Chat / Log switch moved into the manager page header, "Open in herdr" removed there;
a worker's tab keeps its own. Skill doc: ab4cf317. `managers.focus` has no renderer caller left. Layout not checked in the running app.

452 merged 2026-12-30 as 3e70e29a (local, not pushed; plugin 0.16.191), cleaned up: see EPIC-decisions.md.
453 started 2026-12-30 (worker manager-sidebar-453, pane w1:p2S).

454 planned 2026-12-30 (user: "2. Yes, and for worker tabs too"), plan-reviewed (F1 to F10, all settled): replies from the app to other
sessions and worker tabs. Decided by the user: a Docker worker whose manager is closed stays read only, with the true reason (F7).
Tested by the user 2026-12-30: `herdr agent prompt` is refused on a Docker worker (agent_not_ready: docker is the program in front). User: "1.": 454 updated
to use `herdr pane run` for Docker workers with a container name check, committed, and its Docker worker started.
454 review m023 on-track 2026-12-30, with host facts on herdr 0.9.5 (process-info shape; `pane run` takes dash text without `--`). Hand check owed: one Docker reply starting with a dash.
453 review m024 on-track 2026-12-30: Refactor re-review edges after the final review and `step-names.ts` (`broken_tests` path) go beyond the ticket, to be named in its commit request. Needs a host install and refresh before its final review.

454 merged 2026-12-30 as 64b4c6ca (local, not pushed; plugin 0.16.192), cleaned up. Hand checks owed: a reply to an other session, to a host worker, to an idle Docker worker (one starting with a dash).
Limits: no DOM test of the reply boxes; no live herdr check; a docker run option missing from the fixed list refuses every Docker reply.

App showed another chat as this manager (user, 2026-12-30): herdr has session a23b38a1 on pane w1:p1F, the manager is aca736ab; the text shown is the unattended skill update after the merge of 452.
`transcriptSession` (manager-page.ts) trusts the pane's session, so the chat is wrong and a pending approval is never found (no Approve buttons). Assumed, unverified: that run inherited the pane from this terminal and reported itself to herdr.
Second possible weakness, unconfirmed: the page reads the screen once per push and does not retry while the snapshot is unchanged. No task written yet: waits for the user.

453 q010 answered 2026-12-31 (user's choice, after a plan review): keep the general `advanceOffPlan` change in plan.ts (off-plan success edge to an off-plan agent is followed, every workflow); Refactor only: success edge from each builder to the cold review, and the two "re-review" edges to @reviewer removed (replaces their acceptance in m024). Known limits, follow-up not written: repeated off-plan rounds reuse the same handoff file; the two-cold-round limit is not enforced in code.
Wrong chat in the app: the user's herdr restart relinked w1:p1F to aca736ab. Likely cause, in the code-graph repo: the unattended skills update starts its runner and `claude -p` with the whole environment (code-graph.cjs `DO`, `zO`), HERDR_* included. Not read: herdr's own hook (sandbox and auto mode refused). Fix not planned yet: waits for the user.
Fix ticket for the wrong chat: code-graph task 115 (its own repo and queue, not this epic), written 2026-12-31, not started. App safeguard: not planned. 453 q011: host install and refresh done, script copies compared equal.

455 added by the user 2026-12-31; user: start it once 453 is merged and commit its task file (local, no push). Needs the worker image rebuilt first.
