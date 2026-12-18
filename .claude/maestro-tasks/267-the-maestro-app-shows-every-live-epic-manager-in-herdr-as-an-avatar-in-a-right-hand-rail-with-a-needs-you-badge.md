# The Maestro app shows every live epic manager in herdr as an avatar in a right-hand rail with a needs-you badge

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A main-process module, injected with a herdr adapter (the real `herdr` command in the app, a fake in tests), that lists live epic managers across ALL herdr workspaces, not only the project open in the app. Verified on herdr 0.9.5: `herdr pane list` returns per pane `pane_id`, `cwd`, `agent_status`, `terminal_title_stripped`, and for Claude panes `agent_session.value` = the Claude session id. Resolve each pane's `cwd` to its git root, read `.claude/epics/*/state.json` there, and a pane whose session id equals an epic's `manager.session_id` is that epic's manager. Fallback for any epic whose id does not match (an old epic, a manager after `/clear`): the pane title equals the recorded manager name; when matched this way after an id change, the avatar says the manager should re-run set-manager. Data sources for what the rail shows: the avatars come from that join; initials from the epic slug; a colour fixed per project+epic; the tooltip shows epic and project. State comes from herdr's `agent_status` (working; idle or done = waiting; blocked). The needs-you badge = blocked, or an unanswered marked plain question (the marker constant from the plain-questions task) in the manager's conversation, read through the SDK's getSessionMessages in agent-sdk.ts (the only SDK importer; never walk `~/.claude/projects`). Other new manager messages since the user last opened that manager show a smaller unread dot; the seen record lives in the app's user-data folder so it survives a restart. The app is a herdr client per the epic's decision: explicit pane ids only, never `--current` or focused-pane defaults, tolerant JSON parsing (unknown fields ignored, errors read as unavailable), herdr found on the GUI PATH the way the app finds the claude CLI. One new app-only herdr module (owned by this task, added once to the isolation test's reviewed child_process list) holds every herdr call the epic needs (list, read, agent prompt, send-keys, focus); worker-delivery.ts stays as it is. The rail sits at the far right of the root layout beside the session pane, survives a project switch (main-side state, like the worktree log tabs), and polls while the app is open. Without herdr it shows one 'herdr isn't running' state. Clicking an avatar navigates to the manager page route the next task fills; until then it may show a placeholder. Includes tests and a concept-skill note for the new module.

Under the avatars, a "Not running" group lists the closed managers of the project open in the app (only that project; the avatars stay cross-project), each with a "Copy start command" button. An epic is listed when it has at least one task that is not done, its manager is not live by `isManagerSessionLive`, and no avatar already stands for it (the herdr join can see a manager whose heartbeat is stale). The group needs no herdr: it shows under the 'herdr isn't running' state too. A manager live outside herdr has no avatar and is not in this group either: never offer a second session of a live manager.

The button copies one line for any terminal: `cd <launchFrom> && <command>`, with the path shell-quoted. Both values come from the existing `openManagerPlan()` in `src/core/epics.ts` (the one behind `maestro-epic.cjs open-manager`): it resumes the recorded session, else starts a fresh `/maestro-manager <epic>` session, and it already appends the channel flag when `manager_channels` is on. Never build the command or the flag a second time. Compute the plan when the button is clicked, not when the list was polled, so a setting changed or a manager started since then counts: the function throws for a live manager, and the app then copies nothing and says the manager is already running. When the plan's `channels` is `unknown-marketplace`, copy the command without the flag and say why; when it is `on`, say that Claude Code asks to confirm the flag at every start (`CHANNEL_DIALOG_NOTICE`), and when `channelsBlocked` is set, say that a manager reported the channel as blocked. The app only copies: it never launches a manager.

## Acceptance criteria

- [ ] Two managers live in two different projects in herdr both appear in the rail, whichever project the app has open, and stay after a project switch.
- [ ] A manager whose pane cwd is a subfolder of its repository is still found; a manager after /clear is shown (with the re-run set-manager hint) rather than dropped.
- [ ] Initials and colour are stable across restarts for the same project and epic.
- [ ] The badge shows for a blocked manager or an unanswered marked question, not for an ordinary status message (which shows the unread dot); opening the manager clears the dot and the seen record survives a restart.
- [ ] Listing, the join and its fallback, and the badge rule are unit-tested through the module's interface with a fake herdr.
- [ ] With herdr absent the rail shows the empty state and nothing errors; the isolation test lists the new herdr module.
- [ ] The "Not running" group lists the open project's epics that have unfinished tasks and no live manager, with or without herdr; a finished epic, a live manager (in herdr or not) and an epic that already has an avatar are not in it.
- [ ] "Copy start command" copies one line that works from any folder (`cd` to the main checkout, then the command of `openManagerPlan()`): a resume when a session id is recorded, else a fresh `/maestro-manager <epic>` session.
- [ ] With `manager_channels` on, the copied command carries the channel flag; off, it does not; on without a single known marketplace, it is copied without the flag and the app says why.
- [ ] A manager that started after the list was drawn is not offered a second session: the click copies nothing and says it is already running.
- [ ] The group's rule and the copied line (resume, fresh, channels on, off and unknown marketplace, a path with a space) are unit-tested.
- [ ] Tests follow the epic's **Testing depth** decision: unit tests with a fake herdr, no end-to-end, Electron or live herdr test, no complex new setup, and only seconds added to `just test` where possible. Criteria that need live managers in herdr (two projects, a project switch, a restart) are checked by hand at acceptance.

## Touched surfaces

- new core managers module + new app-only herdr module (owner of every herdr call in this epic)
- apps/maestro/src/core/agent-sdk.ts (read a session's messages for another project folder)
- src/main (poller, seen record in user data, IPC handlers); src/shared/ipc.ts, src/preload/index.ts, src/main/ipc.ts
- renderer __root.tsx + new rail component (+ a placeholder manager route and the generated route tree)
- apps/maestro/test/isolation.test.ts (child_process list)
- apps/maestro/.claude/skills (concept note)
- apps/maestro/src/core/epics.ts and manager-channels.ts: read only (`openManagerPlan`, `isManagerSessionLive`, the channel notices). They are bundled into the plugin, so put new code in the managers module instead.
- No plugin change.

## Blocked by

- `266-epic-managers-can-ask-their-questions-as-plain-marked-text-set-per-project-on-the-maestro-page-and-enforced-by-a-hook.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q002 (2026-12-18T13:40:40.791Z)

Question:

> # 267 design question: approve the managers-rail design?
>
> Task: 267-the-maestro-app-shows-every-live-epic-manager-in-herdr-as-an-avatar-in-a-right-hand-rail-with-a-needs-you-badge.md
>
> The design-check start skill said a design pass is needed (a new herdr client and a new cross-project managers module). The brief is below. **What I need decided:** approve it, or name what to change.
> **If unanswered, I'd assume:** the design as written, with the assumptions under "Open questions".
>
> ## Design Brief
>
> **Module:** `src/core/managers.ts`. It produces what the managers rail shows: avatars for live epic managers in herdr across every workspace, plus the open project's "Not running" group. It also builds the "Copy start command" line.
>
> **Concepts touched:** epics (`epics.ts`: `readEpicState`, `isManagerSessionLive`, `openManagerPlan`, `mainCheckoutRoot`; read only), manager channels (`CHANNEL_DIALOG_NOTICE`; read only), plain questions (`MANAGER_QUESTION_MARKER` from `manager-question-gate.ts`), the claude-session bridge (`agent-sdk.ts` `readStoredMessages`, which already wraps `getSessionMessages(sessionId, {dir})`; it gets a small extension only if reading another project's folder needs one), main-side state that survives a project switch (like the worktree log tabs), the isolation test.
>
> **Interface:**
> - `src/core/herdr-client.ts` (new, app-only, the one herdr module; added once to the isolation test's child_process list). It exports `HerdrPort { listPanes(): Promise<HerdrPane[] | null>; readPane(id); promptAgent(id, text); sendKeys(id, keys); focusPane(id) }` and `nodeHerdr({ env })`. `nodeHerdr` uses execFile argv (no shell), herdr is looked up on the GUI PATH the same way the claude CLI is, and every call names an explicit pane id (never `--current` or the focused pane). JSON parsing is tolerant: unknown fields are ignored, and any error or missing binary returns `null`/unavailable, never a throw. `HerdrPane = { paneId, cwd, agentStatus, title, sessionId | null }`. worker-delivery.ts and worker-herdr-relay.ts stay as they are.
> - `managers.ts`:
>   - `snapshotManagers({ herdr, openProjectRoot, readMessages, seen, now }) -> Promise<{ herdr: "ok" | "unavailable"; avatars: ManagerAvatar[]; notRunning: ClosedManager[] }>`
>     - `ManagerAvatar = { key, slug, projectName, projectRoot, paneId, initials, color, state: "working" | "waiting" | "blocked", needsYou, unread, rerunSetManager }`
>   - `startLine(projectRoot, slug, at?) -> { ok: true, line, notices: string[] } | { ok: false, reason: "live" }`. The line is `cd <shell-quoted launchFrom> && <plan.command>`, computed at click time from `openManagerPlan()`. The notices cover `unknown-marketplace` (copied without the flag, with the reason), `on` (`CHANNEL_DIALOG_NOTICE`) and `channelsBlocked`. When the plan throws for a live manager, the result is `{ok:false}` and nothing is copied.
>   - `markSeen(seenFile, key, at)` / `readSeen(seenFile)`: a JSON file whose path main supplies from userData.
>   - Invariants:
>     - The join is per pane: cwd → git main-checkout root → `.claude/epics/*/state.json`; `manager.session_id === pane.sessionId` wins.
>     - The fallback is pane title === `manager.name`, which sets `rerunSetManager`.
>     - `key` = main-checkout root + slug. Colour = a fixed palette indexed by a stable hash of the key; initials come from the slug. Both are stable across restarts.
>     - State: `working`; `idle`/`done` → `waiting`; `blocked`.
>     - `needsYou` = blocked, OR the latest marked question (assistant text containing the marker) has no later user message.
>     - `unread` = an assistant message newer than seen[key] and not needsYou.
>     - `notRunning` = the open project's epics only: at least one task not done, the manager not live by `isManagerSessionLive`, and no avatar for that key. It needs no herdr.
>
> **Hidden behind it:** herdr argv and JSON quirks, git-root resolution, the epic join and its fallback, the badge/unread rule, the colour/initials derivation, the closed-manager rule and the command assembly. The renderer gets one snapshot over IPC.
>
> **Seam:** herdr is true external, so it gets an injected `HerdrPort` (adapters: `nodeHerdr`, and a fake in tests). Transcripts come through an injected `readMessages(sessionId, dir)` (adapters: `readStoredMessages`, and a fake). Epic state files and the seen file are local-substitutable (tmp dirs in tests), so they need no port. `src/main` owns the poll interval, holds the last snapshot (so it survives a project switch), owns the userData path and exposes the IPC (`managers:snapshot`, `managers:copyStartLine`, `managers:markSeen`) through shared/ipc.ts and preload. The renderer adds a rail beside the session pane in `__root.tsx` and a placeholder `/manager/$key` route.
>
> **Alternatives rejected:**
> - (B) Flexible: the join, badge and notRunning as separate exports, with main composing them. Main would then sequence the logic and the tests would have to run through main.
> - (C) managers.ts spawning herdr itself: it can't be tested with a fake, and it breaks "one herdr module".
> - (D) Putting the new code in epics.ts: that file is bundled into the plugin, and the ticket forbids it.
>
> **Tests:** `test/core/managers.test.ts` and `herdr-client` parse tests with a fake herdr and a fake readMessages over tmp epic dirs:
> - two projects listed
> - a subfolder cwd
> - the /clear title fallback with the hint
> - stable initials and colour
> - the badge: blocked / marked question vs the unread dot
> - the seen record round-trip
> - herdr unavailable
> - the notRunning rule
> - startLine: resume, fresh, channels on, off and unknown-marketplace, a path with a space, live → nothing
>
> Plus the isolation-test list entry. No e2e, Electron or live herdr test. No existing tests are deleted.
>
> **Open questions:**
> 1. "Opening a manager" (which clears the dot) = clicking its avatar, i.e. a `markSeen` on navigation. I'll assume yes.
> 2. The poll interval is 5 s while the window is open. I'll assume that's fine.

Answer:

> Approved as written (design A: managers.ts plus the one herdr-client.ts module, injected HerdrPort and readMessages, one snapshot over IPC).
>
> Open question 1: yes, opening a manager means clicking its avatar, which calls markSeen on navigation.
> Open question 2: 5 s polling is fine for herdr pane list. Keep it cheap: re-read a manager's transcript only when its pane state or title changed since the last poll, or at most every 30 s, rather than every 5 s per manager.
>
> Tests: the list in the brief matches the epic's Testing depth decision. Keep them unit-level over tmp dirs with the fake herdr and no new heavy setup. The two-projects, project-switch and restart criteria are checked by hand at acceptance.
