# Report r051: 219-the-user-s-answer-to-a-manager-s-approval-escalation-is-reliably-recorded-and-a-failure-to-record-it-is-visible.md

- Task: 219-the-user-s-answer-to-a-manager-s-approval-escalation-is-reliably-recorded-and-a-failure-to-record-it-is-visible.md
- Written: 2026-12-02T20:40:45.615Z
- From session: containerized-workers-219

Corrected done report for task 219 (supersedes r049). Work is on branch task-219 at commit b702eb11c260b4d753c800cfc0f752eff89dd5bd (parent 591c33739b4b62d22e8ef19bb160c3b42df5ccfd, which carries the implementation). Both commits were approved by the user's recorded answer for their exact HEAD. Not merged.

VERIFICATION: the full suite was GREEN on the host: 261 files, 5013 passed, 14 expected fail, 6 skipped, parity included. The host ran just verify in this worktree after the user's pnpm refresh:runtime, on exactly the tree that b702eb1 commits (the three mirror changes were uncommitted at that moment and are the content of b702eb1). I did not run it myself: my container run showed 76 failures that were a container environment issue (MAESTRO_WORKER_RUNTIME=docker, task 220), which the host run supersedes. The red-suite lines in r049 are withdrawn.

WHAT CHANGED
- A signed Reject is now reported as recorded (the post-write check returned code rejected and was wrongly treated as a failure).
- Every marked escalation answer is reported to the manager session; a failure also goes out as a systemMessage with the reason. Success is reported only after the user-only check accepts the record.
- The unreachable fallback of approval-request works under manager_approval, accepted only with a pending escalation for the exact task, stop and commit.
- maestro-manager skill: confirm with approval-check before saying an answer is recorded; a Reject goes back to the worker with its reason; only a missing record goes to the fallback.
- maestro-architecture hooks.md updated. task-queue epics.md checked, no change needed.
- Tests: three escalation files (44 pass), fixtures hand-built from the documented tool_response shape and labelled not captured live (user agreed). Plugin version 0.16.5, bumped once. Mirrors refreshed in b702eb1.

FINDINGS FOR THE MANAGER
- Direction 1: the config gate was NOT the 216 cause I found. A user record is still written only for a pending escalation for that exact task, stop and commit. The root cause of 216 is NOT confirmed live (no real payload could be captured here).
- Direction 2: the fallback works for both routes (done as above).
- Open: ignored path only in the worktree, packages/typescript-config/node_modules/ (the merge will list it). Tasks 217, 218, 213 and 212 overlap on version and libs: whoever merges second rebases and rebuilds.

POST-MORTEM NOTES: a test round ended with a bare HANDOFF: FAIL that no edge handled; routed to backend with the user's OK. The approval guard blocks prompts and reports that name certain recording commands, so text had to be reworded. Test and backend agents could not write channel files from the worktree; the orchestrator wrote them.

LIVE CHECK AFTER THE MERGE (confirms the 216 root cause): the manager runs its escalate command for a task, the commit stop and a commit, with reason user-approval, and asks the printed question with AskUserQuestion (Approve and Reject, no answers). The user picks Approve. The hook adds a message ("Recorded ..." or "NOT recorded: <reason>"). Then approval-check for the same task, stop and commit must print APPROVED for the worker and the manager. If it fails, report the hook's reason and keep the quoted response shape as the real fixture. Unblock by having the worker run approval-request with its unreachable option in its own pane.

NEXT: merge on the host (a Merge request follows once the merge stop is approved).
