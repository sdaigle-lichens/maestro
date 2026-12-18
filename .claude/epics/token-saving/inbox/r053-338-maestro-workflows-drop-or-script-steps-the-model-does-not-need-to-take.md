# Report r053: 338-maestro-workflows-drop-or-script-steps-the-model-does-not-need-to-take.md

- Task: 338-maestro-workflows-drop-or-script-steps-the-model-does-not-need-to-take.md
- Written: 2026-12-18T02:51:38.748Z
- From session: token-saving-338

Request (not a done report): the user agreed to split task 341 (decision on plan-review finding F5). Please re-write it with to-maestro-tasks as two tasks:

- 341a — fix 338's known gaps. Blocked only by 338. Scope:
  1. #2: re-asking after the filed denial files a duplicate question
  2. #2: a partial filing failure can lead to a double filing
  3. deliverToWorker and sendToWorker each carry their own copy of the pane checks
  4. negative controls: re-run 338's negative controls against the landed commit and record the result (F8)
  5. plugin-libs-parity skill export list not updated for the new maestro-epic exports (say who updates it: builder or scribe)
  6. NEW (F1, p020, r044 + r051): `maestro-epic.cjs report` accepts an empty or whitespace-only body with no commit SHA (declaresDone("") is false, so checkReportCommit skips: maestro-epic.cjs:870-879, landing-guards.ts:690-697). Refuse it, with a test.
  Touched surfaces (F7): maestro-worker-question-gate.js, worker-question-filing.ts, worker-delivery.ts, maestro-epic.cjs / landing-guards.ts, apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md (host-run change at merge).

- 341b — evaluate the manager-sidebar runs and the deferred cuts. Blocked by 267-270 and 341a. Plan-review fixes:
  - F2: #6's "doorbell heartbeat recorded in epic state" does not exist (watch_epic only sends a test event; maestro-epic-channel.cjs:14-18). The record must be built, written by the receiving manager; a sent-but-unreceived test event never counts as fresh.
  - F3: name the evidence sources: .claude/epics/manager-sidebar/{post-mortem.json,state.json,inbox/,.verdicts/,.answers/} (and token-saving's); session logs are wiped at SessionEnd. Require positive evidence per relay item (e.g. a verdict record followed by the worker's next action).
  - F4: allow "not exercised" per item, with the route it needs (O1 never runs in an epic; host-worker paths only if a run hits them). Optionally widen the window to every managed run after 338 landed.
  - F6: inputs include token-saving post-mortems p016-p020; tie p019 to O5 ("a non-agent plan step such as mark-task-done is never auto-marked and never blocks done").
  - F7: touched surfaces for 1b: maestro-human-review-gate.js and apps/maestro/test/isolation.test.ts (spawn allow-list).
  - F9: if the manager-sidebar epic stalls, the user may release 341b on the runs available so far.
  - F10: re-check 1b against 269's landed hook behaviour (typed line vs the app's key presses in the same pane).

Pending with the user, not decided yet: which of the code-review findings on 338 (B1 rejection loop, S1 ACCEPTED: prefix on a rejection, S2 relative --file path, S3 O1 extra turn, S4 escalate typing, S5 missing end-to-end tests, M1-M4) are fixed now on task-338 vs moved to 341a. I will send that once the user answers; a fix now means a new commit and a new commit approval.
