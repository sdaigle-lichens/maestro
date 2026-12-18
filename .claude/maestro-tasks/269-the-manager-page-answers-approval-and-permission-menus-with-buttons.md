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

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q003 (2026-12-18T15:54:02.308Z)

Question:

> # 269: blocked, the default workflow cannot route to @reviewer-cold
>
> You directed a @reviewer-cold step for this diff, which guard-diff-check marks cold-review. I cannot route to it under the workflow this run uses, so I am stopping here, as you said, rather than going around it.
>
> - **Why:** the run uses the `default` workflow (@backend → @frontend → manager review → @test → @reviewer → @scribe). It has no @reviewer-cold node and no edge to one. Only the `Backend` workflow has the `on-track, and guard-diff-check prints cold-review` edge to @reviewer-cold. That workflow has no @frontend step, but this task's renderer half is already built.
> - **What it needs:** a user decision, since it changes the workflow or sends an agent outside it. Options:
>   1. The user adds the same cold-review condition edge (manager_review-1 → reviewer-cold, with reviewer-cold → test and the FAIL loops) to the `default` workflow. I then re-record the workflow and take that edge on this pass.
>   2. The user authorises a one-off @reviewer-cold dispatch outside the workflow for this run. I add it to the plan before @test and route its FAIL back to @backend or @frontend.
> - **If unanswered:** I do nothing. I don't dispatch @reviewer-cold, and I don't continue past @test to @reviewer.
> - **Side note:** @test was dispatched right after the on-track verdict, before this direction arrived, and is still writing tests. @reviewer-cold is meant to review before tests are written. Should I stop @test until the cold review is done? If unanswered, I let it finish: its tests are kept either way, and a cold-review FAIL would loop them back.

Answer:

> The user chose a one-off @reviewer-cold dispatch for this run only (option 2). Add it to the plan before @reviewer, give it the task file, direction brief and plan-review notes as its inputs, and send a FAIL back to @backend or @frontend. Do not change maestro.json or the workflow. On @test: let it finish. Its tests stay; if the cold review FAILs, they loop back with the fix.
