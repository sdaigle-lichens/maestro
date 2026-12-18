# 343: 338's relay cuts checked against real runs

Sources: the main checkout's `/Users/samueldaigle/Documents/gits/maestro/.claude/epics/manager-sidebar/` (state.json, inbox/, .verdicts/, .answers/, post-mortem.json),
`/Users/samueldaigle/Documents/gits/maestro/.claude/epics/token-saving/` (the same files, post-mortem p001-p027), and the signed approval records in the user's
approvals store (`MAESTRO_APPROVALS_DIR`, project key `maestro-8cb10281c0`), cited below as
"approval record <epic>/<task>/<stop>" (one record per stop, so only the last round of a stop survives).
Session logs were not used.

## What ran after 338 landed (2026-12-18, about 03:08)

| Epic | Workers | Runtime | Flags |
| --- | --- | --- | --- |
| manager-sidebar | 267, 268, 269, 270 | docker | manager_approval, approvals_in_manager, code_mode |
| token-saving | 342, 346, 349 (338 itself landed at 03:08) | docker | manager_approval |

Every post-338 worker was a **Docker worker on route B (`manager_approval`)**. No host worker and no
lone (no-epic) task ran. Manager `maestro-mgr-8299ce4c` (manager-sidebar) was set at 02:50:51, before
338 merged: its loaded manager-skill text may predate 338 (the CLI scripts it ran were the new ones).

The records cannot show everything: nothing is logged for a `send`, an `approve` delivery, a pane line or
a doorbell event. "Exercised" below means a record shows the manager's step and then a worker action
that could only follow it.

## Summary

| Item | Verdict |
| --- | --- |
| P0 (delivery checks before typing into a pane) | Exercised, success branch only |
| #7 (ack without re-reading) | Not provable from records |
| 1a (request names "What to judge it on: <file>") | Exercised |
| 4a (approval-request prints the decision; no approval-check first) | Partly: request side only |
| 4b (`approve` types the worker's line itself) | Exercised |
| 1c (manager tells the worker on the hook's RECORDED line) | Exercised (approved escalations, route B) |
| #3 (verdict `--note` delivered with the verdict) | Not exercised |
| #5 (no reply to a done report beyond the ack) | Not provable from records |
| O1 (narrowed: fresh `of` only outside an epic) | Not exercised |
| #2 (worker questions filed by the hook) | Not exercised |

## Per item

### P0: exercised, success branch only

- Review verdicts delivered to Docker panes, each followed by the worker's next step (`/Users/samueldaigle/Documents/gits/maestro/.claude/epics/manager-sidebar/.verdicts/`
  then `/Users/samueldaigle/Documents/gits/maestro/.claude/epics/manager-sidebar/inbox/`):
  - m002 (267, on-track, 13:51:32) then r004 (267 approval request, 14:01).
  - m003 (268, 14:40:21) then r008 (14:45:52).
  - m004 (270, 15:35:37) then r012 (15:45:01).
  - m005 (269, 15:35:58) then q003 (15:36:28) and r014 (16:08).
- `approve` delivery: approval record manager-sidebar/270/commit (`source: "manager"`, commit 76e1c368,
  16:32:16) then r021 (270 merge request, 16:34:08).
- **Not exercised:** the refusal branches (a finished worker, the manager's own pane, another worker's
  pane). Route: a delivery aimed at a finished worker's pane, or two workers whose pane names collide.
  Only 338's tests cover them today.

### #7: not provable from records

- Acks follow reports within seconds (`/Users/samueldaigle/Documents/gits/maestro/.claude/epics/manager-sidebar/state.json` log): r009 14:46:56 then ack 14:47:03; r015
  16:14:07 then ack 16:14:14; r020 16:31:58 then ack 16:32:19.
- Whether the manager re-read the entry first is not recorded, and its skill text may be pre-338.
- Route: any report in a manager session started after 338 landed; proof needs the CLI output kept,
  which no record holds today.

### 1a: exercised

- Every post-338 approval request has the 338 shape ("Approval request: the "<stop>" stop ... What to
  judge it on: <file> ... Judge it with `approve` or `approval-escalate`"):
  - `/Users/samueldaigle/Documents/gits/maestro/.claude/epics/manager-sidebar/inbox/` r004, r006, r007, r008, r010, r011, r012, r014, r016, r017, r019, r020, r021.
  - `/Users/samueldaigle/Documents/gits/maestro/.claude/epics/token-saving/inbox/` r059, r060 (338), r062, r064, r066, r067, r069 (342), r070, r072, r074, r075 (346).
- Files other than the review file are named: r012 and r019-r021 (`notes/270-*-request.md`), r069
  (inbox r068), r074 (`/tmp/claude-501/346-fix-commit.md`).
- Contrast: pre-338 `/Users/samueldaigle/Documents/gits/maestro/.claude/epics/token-saving/inbox/` r040 is a free-form request.

### 4a: partly, request side only

- `approval-request` filed every request above.
- **Not exercised:** the APPROVED / REJECTED print branches. Every record is `decision: approved`, and
  no worker re-requested at a commit already decided. r057 (338's worker, "NOT APPROVED (wrong-commit)")
  predates the landing.
- Not recordable: whether the worker skipped `approval-check` before the request.
- Route: a rejection, then the worker re-runs `approval-request` at the same commit.

### 4b: exercised

- approval record manager-sidebar/270/commit: `source: "manager"`, `suite: "affected-green"`, commit
  76e1c368, 16:32:16.424, after r020 (16:31:58); manager ack of r020 16:32:19; worker r021 merge request
  16:34:08. The worker moved on with no separate `send` needed.
- The earlier 270 commit rounds (r012 8a72667, r019 919b1e4) were overwritten (one record per stop).

### 1c: exercised on approved escalations

- User-source records (signed escalation answers), each followed fast by the worker:
  - approval record manager-sidebar/267/commit b67a960 (config-change) 14:11:39, ack r006 14:11:44, then r007
    merge request 14:15:39.
  - approval record manager-sidebar/268/commit 0b40a20 14:49:58, ack r010 14:50:02, then r011 14:53:04.
  - approval record manager-sidebar/269/commit a49422b 16:15:00, ack r016 16:15:03, then r017 16:16:59.
  - Merges: 267 fb95eed (host-run-change) 14:17:55; 268 14:59:03; 269 5701c87 16:25:13; 270 7fa7064
    16:35:14.
  - token-saving: 338 ce64794 / bab2a08, 342 60bf041 / 7fe36d3, 346 a1765cf / 57588df.
- Not recordable: whether the manager skipped `approval-check` on the RECORDED line.
- **Not exercised:** a `RECORDED (rejected)` line (no rejection anywhere), and route A proper
  (`approvals_in_manager` without `manager_approval`). Route: a user Reject at an escalation; a host
  worker in a project with only `approvals_in_manager`.

### #3: not exercised

- Every verdict was `on-track`: manager-sidebar m002-m005, token-saving m011 (342), m012 (346).
- Route: a `redirect` or `escalate` verdict with `--note` to a Docker worker.

### #5: not provable from records

- Done reports `/Users/samueldaigle/Documents/gits/maestro/.claude/epics/manager-sidebar/inbox/` r005 (267), r009 (268), r013 (270), r015 (269) and `/Users/samueldaigle/Documents/gits/maestro/.claude/epics/token-saving/inbox/` r063
  (342), r071 (346), r076 (349) were each acked, and the workers went on to cleanup or merge.
- No `send` is logged, so "no extra reply" cannot be proven. Route: a Docker done report; proof needs
  pane evidence.

### O1: not exercised

- Every task was in an epic, so the narrowed O1 (342 q006) changes nothing on these runs.
- Route: a lone (no-epic) host worker.

### #2: not exercised

- No question has the hook's `AskUserQuestion <16-hex>` source. All were hand-filed with the `question`
  CLI and a `notes/*.md` source: `/Users/samueldaigle/Documents/gits/maestro/.claude/epics/manager-sidebar/state.json` q002 (267), q003 (269); `/Users/samueldaigle/Documents/gits/maestro/.claude/epics/token-saving/state.json`
  q006-q011. manager-sidebar p001 records one `question` failure and a working retry.
- Route: a covered Docker worker calling `AskUserQuestion`.

## Related post-mortem findings

- mark-task-done recorded as a plan step, so the first `done` was refused: token-saving p009 (278), p019
  (338); manager-sidebar p005 (268), p008 (269, plus a wrong label giving NO ROUTE). Four times.
- Empty inbox reports: token-saving p010 (r003, r008), p020 (r044, r051). 342 now refuses them.
- token-saving p013: a review-verdict EPIPE left delivery unclear; the manager resent with `send`.
