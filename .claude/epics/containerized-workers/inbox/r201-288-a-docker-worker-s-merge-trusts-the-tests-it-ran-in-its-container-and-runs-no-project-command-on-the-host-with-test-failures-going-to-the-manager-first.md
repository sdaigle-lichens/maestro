# Report r201: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md

- Task: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md
- Written: 2026-12-12T14:09:33.677Z
- From session: containerized-workers-288

Approval request: stop "merge", task 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md, commit f6e0259343985bf7d91704f2d58afd2e55ac7597.

Merge task-288 at f6e0259343985bf7d91704f2d58afd2e55ac7597 into the default branch on the host. The plan is in the task's latest review file (.review-2.md, section "Merge plan"): the host merge brings main in (nothing taken in from the container), runs only git for this Docker worker's task, and refuses unless the tested record matches the commit; the manager runs the full suite once on the merged result. Full report: r200 (the last full run at 01:27:56Z is not a run of this commit; later corrections had targeted tests; the merge-turn gate gap is described there and goes to its own host task).

Note: the approval-request command refused here ("epic state.json out of date in this container, the host changed it after this container started"), so I send this request as a report whose body begins "Approval request:", the form approval-check names. If you need me restarted with --resume for the merge step, say so.
