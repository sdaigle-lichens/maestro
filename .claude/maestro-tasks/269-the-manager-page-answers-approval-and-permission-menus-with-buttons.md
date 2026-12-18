# The manager page answers approval and permission menus with buttons

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Precondition, done by the user on the host before this task is spawned and recorded in this file by the manager: with their real Claude Code (it needs their login), which keys select each option of an approval-escalation question menu and of a tool permission prompt when sent through `herdr agent send-keys`, with the Claude Code and herdr versions. If keys cannot be sent reliably, the task is not spawned. Then: when a manager is blocked on a menu the page recognises, it shows buttons that press that menu's keys through herdr, so the answer is a real menu pick and the existing human-review-gate hook signs approval records exactly as today; the app writes no approval record itself. Recognised: an approval escalation or approval-request question (the pending question in the transcript carries the approval-escalation marker AND the screen shows its menu) -> Approve / Reject, with the path of the task's latest review file (the worktree's first) and an action that opens it; a tool permission prompt -> Allow once / Deny. The screen is re-read right before sending, and the send is refused if it changed. Anything unrecognised keeps the read-only screen and 'answer this in herdr', with no keys sent.

## Acceptance criteria

- [x] The precondition's result (versions, keys per option) is recorded in this task before it is spawned.
  Result (2026-12-18, Claude Code v2.1.352, herdr 0.9.5, scratch session in manual mode, keys sent with `herdr agent send-keys <pane> <key>`):
  - herdr reports the pane's `agent_status` as `blocked` while either menu is open.
  - Approval question menu (`AskUserQuestion`, options Approve / Reject): options are numbered `1. Approve`, `2. Reject`, `3. Type something else`. A single digit key picks that option at once, no Enter needed: `1` recorded Approve, `2` recorded Reject.
  - Tool permission prompt (Bash): `1. Yes`, `2. Yes, and always allow access to <folder> from this project`, `3. Yes, and switch to auto mode`, `4. No`. `1` allowed once (the command ran). `esc` denied (the command did not run; the turn stopped with "Interrupted · What should Claude do instead?"). The list's length varies by prompt, so Deny must not be a fixed digit: use `esc`, or the digit read from the `No` line of the re-read screen.
- [ ] The managers-rail skill's frontmatter `description` mentions the manager page (left out by 268).
- [ ] Approve from the page leads the worker's approval-check to report approved, with the record written by the existing hook.
- [ ] The approval card shows the latest review file path and opens it.
- [ ] An unrecognised menu shows no buttons, and a screen that changed since it was read refuses the send.
- [ ] The recogniser is unit-tested on recorded screen snapshots and transcript entries.
- [ ] Tests follow the epic's **Testing depth** decision: unit tests on snapshots and a fake herdr (the recogniser, the changed-screen refusal, which keys each button sends), no end-to-end, Electron or live herdr test, no complex new setup, and only seconds added to `just test` where possible. An approval recorded by the real hook is checked by hand at acceptance.

## Touched surfaces

- renderer manager page (approval card)
- core managers module and the herdr module (send-keys)
- src/shared/ipc.ts, src/preload/index.ts, src/main/ipc.ts
- parallel OK with the reply-box task, merge order this task then the reply-box task, which rebases

## Blocked by

- `268-a-manager-s-page-shows-its-conversation-and-open-question-and-the-user-replies-from-the-maestro-app.md`
