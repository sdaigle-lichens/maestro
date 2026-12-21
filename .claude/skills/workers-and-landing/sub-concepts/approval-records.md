# Approval records

The code side of `manager-approval.ts`. Routes, liveness and the user-answer flow are in
[Epics](../../task-queue/sub-concepts/epics.md), sections Manager approval and User-answered approvals.

## What a record covers

A record is for one project, epic, task, stop (`human review`, `commit` or `merge`) and commit.

- **Signed:** a version tag, project, epic, task, stop, commit, decision, note and time.
- **Not signed:** `suite`, `answer` and `escalation`. Never let a new decision rest on them.
- **Only a `user` record carries a signature**, and `findApproval` refuses a `user` record without a valid
  one. `source` itself is outside the payload, so a new signed kind of record must add it there first:
  today "signed" and "answered by the user" mean the same thing.
- `sameCommit` needs at least 7 hex characters. `same` in `merge-trust.ts` is a plain prefix match, safe
  only because `parseTestRecord` checked the record first.
- The `affected-green` suite result is accepted for human review and commit, never for merge.

## Which commit a stop is about

`stopCommitFor` decides. A merge uses the branch's tip, not the worktree's HEAD. A container never falls
back to the main checkout's commit; it gets `noStopCommitReason` instead.

## Numbered record files (`386`)

Approval records and pending escalations are also written as new numbered files, so a running container that
keeps showing a replaced file's old content still reads the newest record. `approval-record-files.ts` owns the
grammar; `manager-approval.ts` reads and writes through it.

| Item | Rule |
| --- | --- |
| Record | `<keyDir>/<stop>/<seq>-<commit>.json` (`<seq>-nocommit.json` when the commit is not a SHA) |
| Pending escalation | `<keyDir>/<stop>.escalation/<seq>-<commit>.json` |
| Delete | `<seq>-tombstone` (empty); a clear writes one only when the newest file is not one already |
| `seq` | max+1 of the numbered names present, under `<folder>.lock` on the host; never a clock; older names pruned on each write |
| Reader | trusts only the newest numbered name. A tie, a name outside the grammar, a link, more than one link or over 64 KB is `bad`: malformed, never an older file |
| Legacy file | `<stop>.json` and `<stop>.escalation.json` are still written beside each numbered file, for older containers |
| Container, no numbered file, legacy file only | `older-host`: not approved (the host plugin predates `386`) |
| Host, legacy file only | read as before (records from before `386`) |
| Host, both present and texts differ | both are judged; a refusal from either refuses. A legacy file never approves what the newest numbered file does not |

Do not add a reader that falls back to an older numbered name or to the legacy file in a container.

## Reopening a stop

`escalateStop` deletes the stop's old record. At the same commit, only a rejection by the user can be
reopened, and only with the reason `user-approval`.

## Reading the user's answer

An answer counts only when all of these hold:

- it starts with Approve or Reject;
- its question carries the escalation marker and names the pending commit;
- with several marked questions, it pairs with its own;
- it was not filled in before the user saw it (`prefilledMarkedAnswer`).

`classifyApprovalPrompt` is separate: it spots commit and merge prompts by question and label text.
Change it together with any skill that words those prompts.

## Escalation reasons

`ESCALATION_REASONS` is the full list. The table in Epics leaves out `host-run-change` and
`user-approval`.

**`classifyEscalation` is not the host-run check.** It sees only the paths the manager passed with
`--paths`, with no project prefix and no hook files, and it reports `host-run-change` only when
`config-change` didn't already match. In a project below the git top, a repository path to one of its
scripts does not match there. `planTrust` at merge time computes the paths from git and passes the
prefix; that one decides.

The two lists also differ on purpose:

| List | File | Matches |
| --- | --- | --- |
| `HOST_RUN` | `merge-trust.ts` | From the project's root: what the host would run |
| `CONFIG_SURFACES` | `manager-approval.ts` | Anywhere in the path: also agent instructions, workflows, handoffs and reports |
