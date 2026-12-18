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
