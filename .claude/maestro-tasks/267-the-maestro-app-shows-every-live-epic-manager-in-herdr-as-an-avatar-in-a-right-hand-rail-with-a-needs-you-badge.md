# The Maestro app shows every live epic manager in herdr as an avatar in a right-hand rail with a needs-you badge

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A main-process module, injected with a herdr adapter (the real `herdr` command in the app, a fake in tests), that lists live epic managers across ALL herdr workspaces, not only the project open in the app. Verified on herdr 0.9.5: `herdr pane list` returns per pane `pane_id`, `cwd`, `agent_status`, `terminal_title_stripped`, and for Claude panes `agent_session.value` = the Claude session id. Resolve each pane's `cwd` to its git root, read `.claude/epics/*/state.json` there, and a pane whose session id equals an epic's `manager.session_id` is that epic's manager. Fallback for any epic whose id does not match (an old epic, a manager after `/clear`): the pane title equals the recorded manager name; when matched this way after an id change, the avatar says the manager should re-run set-manager. Data sources for what the rail shows: the avatars come from that join; initials from the epic slug; a colour fixed per project+epic; the tooltip shows epic and project. State comes from herdr's `agent_status` (working; idle or done = waiting; blocked). The needs-you badge = blocked, or an unanswered marked plain question (the marker constant from the plain-questions task) in the manager's conversation, read through the SDK's getSessionMessages in agent-sdk.ts (the only SDK importer; never walk `~/.claude/projects`). Other new manager messages since the user last opened that manager show a smaller unread dot; the seen record lives in the app's user-data folder so it survives a restart. The app is a herdr client per the epic's decision: explicit pane ids only, never `--current` or focused-pane defaults, tolerant JSON parsing (unknown fields ignored, errors read as unavailable), herdr found on the GUI PATH the way the app finds the claude CLI. One new app-only herdr module (owned by this task, added once to the isolation test's reviewed child_process list) holds every herdr call the epic needs (list, read, agent prompt, send-keys, focus); worker-delivery.ts stays as it is. The rail sits at the far right of the root layout beside the session pane, survives a project switch (main-side state, like the worktree log tabs), and polls while the app is open. Without herdr it shows one 'herdr isn't running' state. Clicking an avatar navigates to the manager page route the next task fills; until then it may show a placeholder. Includes tests and a concept-skill note for the new module.

## Acceptance criteria

- [ ] Two managers live in two different projects in herdr both appear in the rail, whichever project the app has open, and stay after a project switch.
- [ ] A manager whose pane cwd is a subfolder of its repository is still found; a manager after /clear is shown (with the re-run set-manager hint) rather than dropped.
- [ ] Initials and colour are stable across restarts for the same project and epic.
- [ ] The badge shows for a blocked manager or an unanswered marked question, not for an ordinary status message (which shows the unread dot); opening the manager clears the dot and the seen record survives a restart.
- [ ] Listing, the join and its fallback, and the badge rule are unit-tested through the module's interface with a fake herdr.
- [ ] With herdr absent the rail shows the empty state and nothing errors; the isolation test lists the new herdr module.

## Touched surfaces

- new core managers module + new app-only herdr module (owner of every herdr call in this epic)
- apps/maestro/src/core/agent-sdk.ts (read a session's messages for another project folder)
- src/main (poller, seen record in user data, IPC handlers); src/shared/ipc.ts, src/preload/index.ts, src/main/ipc.ts
- renderer __root.tsx + new rail component (+ a placeholder manager route and the generated route tree)
- apps/maestro/test/isolation.test.ts (child_process list)
- apps/maestro/.claude/skills (concept note)
- No plugin change.

## Blocked by

- `266-epic-managers-can-ask-their-questions-as-plain-marked-text-set-per-project-on-the-maestro-page-and-enforced-by-a-hook.md`
