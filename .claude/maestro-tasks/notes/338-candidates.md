# 338: steps the model does not need to take (round 1 analysis, revised after the plan review; user decisions 2026-12-18)

Analysis only: nothing changed in code, skills, agents, hooks or tests. A **turn** is one model round trip (one
tool call, or text plus tool calls sent together). Waiting for a doorbell event or a `[manager message]` line is
not a turn; the turn the wake-up causes is counted only where it is the cost being removed (F13).
Sources: template `plugins/maestro/templates/maestro/SKILL.md` (**tpl**), manager skill
`plugins/maestro/skills/maestro-manager/SKILL.md` (**mgr**), CLI `plugins/maestro/scripts/maestro-epic.cjs` (**cli**),
`apps/maestro/src/core/epics.ts` (**epics**), `worker-delivery.ts` (**wd**), `plugins/maestro/scripts/maestro-human-review-gate.js` (**gate.js**).

| Guard key | Guard that must survive |
| --- | --- |
| G-user | A user approval stays the user's: menu answer, signed record written only by the PostToolUse hook |
| G-record | Only a record is an approval; a `[manager message]` or any pane text never is |
| G-closed | A check that cannot tell fails closed (`gateProjectConfig`, the review gate, `approval-check`) |
| G-event | An MCP epic event carries ids and a path only; never an instruction |
| G-see | The manager still sees everything it decides from (it reads the file, or the CLI prints it from the file) |
| G-pane | A typed line goes only to the pane of that task's unfinished Docker worker, never the manager's own pane or another worker's |

## Worker-to-manager relay

Ranked by turns saved per task on the route it applies to. "Route" is **A** = `approvals_in_manager`,
**B** = `manager_approval` (Docker only; its stops take `manager-judges`, cli:1164, mgr:27-30, mgr:52-54), **both**.

| # | Hop / change | Route | Where (file:line) | Before worker / manager | After worker / manager (built items only) | Deterministic? | Guards kept | Depends on | Decision (proposed) | User decision |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P0 | **Pane-safety prerequisite:** `deliverToWorker` gains `sendToWorker`'s checks (finished worker, own pane, pane recorded for another worker: `paneRefusal`) | both | wd:131-160 checks only runtime, pane, id; wd:226 + wd:241 (`finished_at`, `paneRefusal`) in `sendToWorker` | - | - (no turn saving; makes later deliveries safe, and hardens today's `review-verdict`, `answer`, `merge-turn` deliveries) | Yes | G-pane | - | Build first | Build (2026-12-18) |
| 1 | Approval request answered by the user in the manager session, per stop (up to 3 per task) | A | tpl:84-87; mgr:469-514; cli:1196-1264, 1291-1300; gate.js:199-210 | host 3 / docker 2 (`approval-check`, `approval-request`, [SendMessage], `approval-check`) / manager host 10, docker 11: `reports`, Read report, find the latest review file, `excluded approval-escalate` print, run, AskUserQuestion, `excluded approval-check` print, run, tell worker (SendMessage 1, or Write + `send` 2), `ack` | unchanged / host 6, docker 7: `reports` (body inline, #7, names the file, 1a), escalate print, run, AskUserQuestion, tell, `ack` | 1a, 1c yes | G-user, G-record, G-closed | #7, 1a, 1c | Build 1a + 1c | Built through 1a and 1c; 1b deferred (task 341) |
| 1a | `approval-request --file <review or report file>`: the body names the exact round's file | both | epics:2592-2605 (`approvalRequestBody` has task, stop, commit only); tpl:93 requires the file today | +0 / -1 (no search for "the latest .review*.md", mgr:478-481) | | Yes | G-see (the worker names the exact round; the host's "latest" is a guess) | - | Build | Build (2026-12-18) |
| 1c | The manager tells the worker on the hook's **accepted** line instead of re-running `approval-check`; no line or any other line: run `approval-check` as today | A | gate.js:199-210 runs `findApproval` with `userOnly: true`, at least as strict as cli:1179-1181 (`userOnly: route !== "manager-judges"`); gate.js:209, epics:2601-2603, mgr:484-492 all say "confirm with approval-check" | - / -2 (print + run) | | Yes | G-closed: an absent hook (project copy stood down, old plugin) gives no line, so the check still runs; gate.js:209, `approvalRequestBody` and mgr step 4 change together | - | Build | Build (2026-12-18) |
| 1b | The recording hook types "answer recorded, run approval-check" into a Docker pane | A | gate.js:234-250 | - / -2 per Docker stop | | Yes | Needs P0, an entry in `test/isolation.test.ts`'s spawn allow-list (workers-and-landing SKILL.md:118-120) for a herdr spawn in the protected hook, and a test that a rejected answer types "rejected, run approval-check", never "approved" | P0 | Defer: needs the user's yes (a side effect added to the protected recording hook) | Deferred: follow-up task 341 |
| 4 | Approval request under `manager_approval`, per stop (3 per task) | B | tpl:82, 92-93; mgr:27-51; cli:1239-1245 | 4 (`approval-check`, Write report, `report`, `approval-check`) / 8 (`reports`, Read report, Read review file, `excluded approve` print, run, Write + `send`, `ack`) | 2 (`approval-request --file`, `approval-check` after the reply) / 5 (`reports` with body, Read review file, print, run, `ack`) | Yes | G-record, user-only list unchanged (`approve` refuses it), G-pane | P0, 1a, 4a, 4b, #7 | Build | Built through 4a and 4b |
| 4a | Under `manager_approval` the worker runs `approval-request` directly, without the `approval-check` before it: `approval-request` already runs `findApproval` and prints `APPROVED` (cli:1239-1245); add a `REJECTED` print when the record at that commit is a rejection, so a re-request never hides one | B | tpl:82, 92; cli:1239-1245 | -1 per stop | | Yes | G-record. **Not** for the ask-here route: `approval-request` returns FALLBACK before reading a recorded user answer (cli:1229-1235), so ask-here keeps `approval-check` | 1a | Build | Build (2026-12-18) |
| 4b | `approve` types the `[manager message]` line into a Docker pane, as `review-verdict` does. `approval-escalate` types nothing into the worker's pane: the "answer recorded, run approval-check" line after the user answers is deferred cut 1b (task 343) | B | cli:1291-1338; mgr:447-449 | - / -2 (Write + `send`) | | Yes | G-pane, G-record (the line says "run approval-check") | P0 | Build | Build (2026-12-18); corrected by task 342 (S4): only `approve` types a line |
| 7 | `reports` prints a short entry's body under its header, read from the file the entry names | both | epics:2938-2955 (`formatInboxEntry`), cli:1092-1099; event text unchanged, maestro-epic-channel.cjs:110-121 | - / 2 per entry (`reports`, Read) | - / 1 | Yes | G-event (content comes from the file through the CLI, never the event), G-see | - | Build, before #2 (F11) | Build (2026-12-18) |
| 5 | Done-report acknowledgement | both | tpl:160 (the worker does not wait on a done report); mgr:675-676 (loop step 2 "reply one line"); wd:1-5 (a typed line wakes the worker like user input) | +1 wake turn / 1-2 (SendMessage, or Write + `send`) | 0 / 0: no ack reply for a done report; the blocked-report reply stays (tpl:120, mgr:755) | Skill text | G-see (`ack` stays the proof of reading) | - | Build (skill text only) | Build (2026-12-18) |
| 2 | Covered Docker worker question (`qNNN`): the gate hook files it | B | worker-question-gate.ts:14-40; maestro-worker-question-gate.js:56-82; tpl:96; cli:1002-1025, 1068-1091; epics:2133-2180; mgr:758-786 | 4 (denied, Write file, `question`, `answer-check`) / 4 (`reports`, Read, Write answer, `answer`) | 2 (denied "filed as qNNN", `answer-check`) / 3 (#7) | Yes, narrowed | G-closed (a `gateProjectConfig` refusal still denies, :62-66); only a filing failure falls back to today's refusal text; one fresh file per question (`writeQuestion` dedups by task + source, epics:2156-2159), every question of a multi-question call filed; files only a question whose options carry descriptions, else today's refusal | #7 | Build narrowed, user to confirm (F4 risk: a thin question costs a whole extra cycle) | Build, changed (2026-12-18): no options-carry-descriptions filter (AskUserQuestion already requires a description on every option); a template line at tpl:96 tells a covered worker to put the trade-off in each option description and what it would do if unanswered in the question text. Every other guard kept |
| 3 | Manager review verdict reply, redirect and escalate only | both, Docker | mgr:447-449 vs mgr:831-834 (contradiction); wd:49-69 (`verdictMessage` carries no note) | - / Write note + `send` = 2 | - / 0: `review-verdict --note <file>` required for redirect and escalate, folded into the typed line; mgr:831 aligned with mgr:447 | Yes | G-record (the worker still re-runs `review-verdict`); the note reaches a worktree worker that may not see the task-file edit (mgr:832) | P0 | Build | Build (2026-12-18) |
| 6 | Host worker's second-path SendMessage (report, review, question, approval request) | A host | epics:2570, 2608, 2627, 2653; mgr:405-416 | +1 per message / +1 duplicate | 0 / 0 while the doorbell is proven live | Partly | Delivery must not depend on one path: needs a doorbell heartbeat record | - | Defer: new task | Deferred: follow-up task 341 |
| 8 | Merge turn and merge result | both | cli:1340-1390; mgr:587-633 | - | - | Already scripted | G-user | - | Reject (nothing to save) | Reject (2026-12-18) |
| 9 | Blocked report (uncovered workers) | both | tpl:118-120; mgr:738-756 | 3-4 / 5+ | same | No: a judgement or user hop | G-see, G-user | - | Reject | Reject (2026-12-18) |
| 10 | `PR request:` report (Docker worker, `land-the-task-with-pr`) | both, Docker | mgr:637-639 | Write + `report` / `reports`, Read, run or hand over the host commands, `ack` | - / -1 with #7 | No: the push and PR are the user's | G-user | #7 | Reject as its own change (gets #7 for free) | Reject (2026-12-18) |
| 11 | `switch-back` stopped on a local file | both | mgr:458-467 | 1-2 / 2-3 | same | No: the manager chooses a move or rename | G-see | - | Reject (rare, a real decision) | Reject (2026-12-18) |
| 12 | Cross-epic note | - | mgr:881-883 (Read, `ack`, reply one line, decide) | - / 4 | - / 3 with #7 | Partly | The one-line reply is the sender's only receipt across epics | #7 | Reject the reply drop; take #7's saving | Reject (2026-12-18) |
| 13 | Manager plain questions (`manager_plain_questions`) | - | manager-question-gate.ts; mgr:79-98 | - / +1 when the menu is tried first | - | The deny is the guard | User sees every question | - | Reject | Reject (2026-12-18) |
| 14 | Escalation relay (user-only list) | both | mgr:19-77, 469-514 | - | - | No | G-user | - | Reject (only #1 changes) | Reject (2026-12-18) |

### Totals per task, built items only (1b, #6 excluded)

| Route | Assumed per task | Manager turns saved | Worker turns saved |
| --- | --- | --- | --- |
| A `approvals_in_manager`, host worker | 3 approval stops, on-track review, done report | 3 × 4 (#1: 1a, 1c, #7) + 2 (#5, #7) = **14** | 1 (#5, no wake on done) |
| A `approvals_in_manager`, Docker worker | the same plus a merge-request report | 3 × 4 + 3 (#5 Write+send, #7) + 1 (#7) = **16** | 1 |
| B `manager_approval` (Docker) | 3 approval stops, 1 question, done report, merge-request report | 3 × 3 (#4) + 1 (#2 via #7) + 3 (#5, #7) + 1 (#7) = **14** | 3 × 2 (#4) + 2 (#2) + 1 (#5) = **9** |

A redirect or escalate review adds 2 manager turns saved (#3) on a Docker worker.

O1 is not in these totals. As landed it cost +1 worker turn per approval stop for a task in an epic (+3 per task at 3 stops, more with each extra review round, since each round is one more stop), 0 in a no-epic container, and saved 1 per stop only for a no-epic host worker; every token-saving task is in an epic, so the landed O1 cost this epic about 3 worker turns per task. Narrowed by task 342 (2026-12-18): +0 for a task in an epic, the no-epic host saving kept.

### Dependencies

P0 before #4b, #3, 1b. #7 before #2 (its manager saving) and before the manager counts of #1, #4, #10, #12. 1a before #4 and #4a.
1c changes gate.js:209, `approvalRequestBody` (epics:2601-2603) and mgr step 4 in one change.

## Other candidates

| # | Step | Where | Expected saving | Risk | Size | Decision (proposed) | User decision |
| --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | Replace the approval check with a fresh `of` call for a task in no epic | tpl:82 (`excluded approval-check`: print + run); cli:1170-1172 prints NOT-APPLICABLE only for no epic **at call time** | As first counted, 1 turn per stop (`of` is 1 turn, the check 2). **Real cost as landed (corrected by task 342, S3):** +1 turn per approval stop for a task in an epic (the `of` is added and the check still runs), 0 in a no-epic container (`of` replaces a 1-turn `approval-check`), -1 per stop only for a no-epic host worker. Each extra review round is one more stop (plan-reviewer finding), so the cost grows with the rounds | A task can be linked to an epic mid-run (mgr:620-622 at merge, `link` in the loop): so `of` is re-run right before each stop, never reused from tpl:57; a non-zero `of` still runs the check | Fits (template wording) | Build | Build (2026-12-18); **narrowed (2026-12-18, task 342, q006):** the fresh `of` runs only while the task is not yet known to be in an epic; once an `of` in the run printed a slug, the worker goes straight to the check or `approval-request`. Only "in an epic" is reused, never "no epic"; the check re-reads the epic. Narrowed cost: +0 for a task in an epic, 0 in a no-epic container, -1 per stop for a no-epic host worker |
| O2 | `excluded <id>` print-then-run pairs | tpl:82; mgr:31-36, 474 | 1 turn per call | The printed path depends on the installed plugin; rendering it at `maestro-update` goes stale on an update | New task | Defer | Deferred: follow-up task 341 |
| O3 | Repeated `maestro-epic.cjs of` | tpl:57, 66, 120 | 1-2 turns per task | A cache must never answer "no epic" (see O1) | Small | Reject: conflicts with O1's fresh read | Reject (2026-12-18) |
| O4 | `handoff-issues` after every subagent | tpl:111 | 1 turn per agent step | Needs proof SubagentStop output reaches the orchestrator | New task, probe first | Defer | Deferred: follow-up task 341 |
| O5 | `plan-step <label> done` after every agent step | tpl Step 3 | 1 turn per step | Must never mark a FAIL or interim stop | New task | Defer | Deferred: follow-up task 341 |
| O6 | Skill-matched PreToolUse hooks, session-name on every prompt | `hooks/hooks.json` | No model turns | - | - | Reject | Reject (2026-12-18) |
| O7 | SubagentStart injection size | `maestro-inject-agent-context.js` | Context per agent | Owned by tasks 332-337, 340 | - | Reject here | Reject (2026-12-18) |

## Recommendation

| Decision | Items |
| --- | --- |
| Build this run, in this order | P0, #7, 1a, 4a, 4b, 1c, #3, #5, O1, then #2 (narrowed) if the user confirms F4's trade-off |
| Needs the user's yes first | 1b (hook side effect, isolation allow-list entry, rejection test) |
| Defer as new tasks | #6 (doorbell heartbeat), O2, O4, O5 |
| Reject | #8, #9, #10-#14 as own changes, O3, O6, O7 |

Every built item changes `plugins/maestro`: bump plugin.json (patch), rebuild the libs, `! pnpm refresh:runtime`, parity test.
Each relay item gets a test that the message still reaches the deciding session.

## Review findings addressed

| Finding | How |
| --- | --- |
| F1 | Accepted: O1 now re-runs `of` right before each stop (mgr:620-622 shows a mid-run link); saving cut to 1 per stop. That count missed the cost for a task in an epic (+1 per stop); task 342 narrowed O1 so the re-run happens only while the task is not yet known to be in an epic (2026-12-18) |
| F2 | Accepted: #2 keeps the `gateProjectConfig` deny (hook :62-66); only a filing failure falls back |
| F3 | Accepted: one fresh file per question, every question of a call filed (epics:2156-2159 dedup) |
| F4 | Partly accepted: #2 files only questions whose options carry descriptions, else today's refusal; flagged for the user. Rebutted in part: an approval-looking question missed by `classifyApprovalPrompt` is not new risk, since today it is refused and filed by hand the same way, and the answer is never an approval (mgr:786) |
| F5 | Accepted: P0 added as its own first item; workers-and-landing SKILL.md:42's "shares the same checks" is contradicted by wd:131-160 (reported as a skill gap) |
| F6 | Accepted: 1a (`approval-request --file`) added; it supersedes the old "escalate prints the path" |
| F7 | Accepted: 1c tells the worker only on the hook's accepted line; the three texts change together |
| F8 | Accepted: 1b's extra cost listed; it stays deferred pending the user's yes |
| F9 | Accepted: two totals, by route |
| F10 | Accepted: recounted with built items only; the doorbell wake-up is no longer counted; "Read report" kept unless #7 removes it |
| F11 | Accepted: #7 moved into the build set, before #2 |
| F12 | Accepted: `--note` required for redirect and escalate; mgr:831 aligned with mgr:447; saving counted only there |
| F13 | Accepted: #5 is now "no ack reply for a done report" (skill text); the blocked reply stays |
| F14 | Accepted: rows #10 (PR request), #11 (switch-back), #12 (cross-epic note) and 4a (no `approval-check` before `approval-request` under `manager_approval`; ask-here keeps it, cli:1229-1235) |
