# Report r071: 221-a-docker-worker-carries-on-after-its-manager-s-review-verdict-without-being-restarted.md

- Task: 221-a-docker-worker-carries-on-after-its-manager-s-review-verdict-without-being-restarted.md
- Written: 2026-12-04T17:22:46.041Z
- From session: containerized-workers-221

Outcome: interim, blocked on test files

Task 221 is implemented in the worktree /Users/samueldaigle/Documents/gits/maestro-task-221 (nothing committed). The manager review passed (m029). The remaining step is the six new test files, and my permission guard blocks me and my subagents from writing them: it scans the text of a file for manager-only words, and these tests have to mention them. Please write them from your session (the guard does not apply to you), in apps/maestro/test/core/ of that worktree, then tell me and I will run the suite, lint and typecheck and continue to the reviewer and scribe steps.

Files and what each must assert (use the real APIs in apps/maestro/src/core/worker-delivery.ts, epics.ts and approval-guard.ts, and the harness of stale-body-and-epic-state-200.test.ts):

1. worker-delivery-221.test.ts: deliverToWorker with an injected fake PaneRunner. A docker worker with a recorded pane gives status delivered and the runner receives the pane and a line that starts with the manager-message marker. A host worker and a task with no worker give skipped and the runner is never called. A docker worker with no pane gives failed/no-pane, a malformed pane gives failed/invalid-pane, a runner returning ok false gives failed/unreachable with the runner's error in the detail. deliveryReport: empty for skipped, names the pane when delivered, says NOT delivered plus the reason plus the line to type by hand on failure. verdictMessage names the task, round, the confirm command and that it is never the user's approval, and notes a capped redirect as escalate. mergeOutcomeMessage covers merged (with sha), refused (with reason) and verify-failed (with the failing file).

2. review-verdict-221.test.ts: on the host, recordReviewVerdict for on-track, redirect and escalate writes the state entry AND a file epic/.verdicts/<id>-<task>.json (kind verdict, id, task, verdict, effective), plus a .gitignore containing a star. A second redirect is recorded effective escalate, capped, in the file too. A repeat run reports already. With MAESTRO_WORKER_RUNTIME=docker and a state.json put back to its pre-verdict content (stale), recordReviewVerdict confirms from the verdict file (already true) and state.json stays byte-identical; with no verdict file it throws the wait message that mentions [manager message] and writes nothing.

3. container-stale-read-221.test.ts: the stale guard is unchanged (assertFreshShared refuses a container write after a host rename and allows the host). In a container with a stale state.json, the verdict is read from the new file, and writeReport adds only a new inbox file and leaves state.json byte-identical.

4. approval-guard-221.test.ts: with approvalGuardHit, text that only mentions the manager-only words (a REPL log line, a grep) returns null. A real run of the epic CLI's manager-only subcommands from Bash or a REPL snippet returns command, a file write into the records directory returns record, a write into the key directory returns key. This is the manager's required condition: the narrowing must not let a real write or command through.

5. done-stale-221.test.ts: done in a container (MAESTRO_WORKER_RUNTIME=docker) is not blocked by a stale copy of an UNRELATED task file (the output has no out-of-date message and does not name it), and is still refused, naming the file, when the finishing task's own file is stale. Reuse run() and makeStale() from the 200 test.

6. merge-ack-221.test.ts: acknowledgeMergeRequestReports(root, task, by) acknowledges only the merge-request report and returns its id; a plain interim report stays waiting. With none waiting it returns an empty list and leaves state.json byte-identical. A task in no epic returns an empty list.

Not covered by any of these: the end-to-end merge command in a real git worktree.
