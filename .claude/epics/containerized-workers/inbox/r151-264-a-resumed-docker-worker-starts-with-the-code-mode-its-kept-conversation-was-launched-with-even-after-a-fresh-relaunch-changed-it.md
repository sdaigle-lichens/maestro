# Report r151: 264-a-resumed-docker-worker-starts-with-the-code-mode-its-kept-conversation-was-launched-with-even-after-a-fresh-relaunch-changed-it.md

- Task: 264-a-resumed-docker-worker-starts-with-the-code-mode-its-kept-conversation-was-launched-with-even-after-a-fresh-relaunch-changed-it.md
- Written: 2026-12-08T00:05:05.443Z
- From session: containerized-workers-264

Outcome: task 264 is done and committed on task-264 as ef02b7180f66c0e8a0f35029c56a0f6980a1feea (on top of 04d4fda8). A resumed Docker worker now uses the Code Mode its kept conversation was started with.

Verified: on this commit's tree, after the host ran `pnpm --dir <worktree> refresh:runtime`, parity.test.ts passes (44 of 44) and `just verify` is green (321 test files, 6188 passed, 0 failed).

Findings:
- Every fresh launch saves `maestro-code-mode` (on/off) in the worker's transcript directory; `--resume` reads it first, then the epic worker record, then maestro.json, and prints `resuming with Code Mode on|off (from <source>)`.
- A resume whose docker run exits non-zero prints one line naming the Code Mode and its source. It cannot confirm the refusal reason, so it says "if Claude refused over Code Mode".
- manager_approval and approvals_in_manager stay first-write-wins; epics.ts is unchanged and a test pins it.
- Caveat: the file is written before `docker run`, so a failed fresh launch still updates it. Documented in the task-queue epics sub-concept.
- Docs: the repo has no docker-workers skill; resume is documented in task-queue's epics sub-concept and the maestro-architecture SKILL.md.

Post-mortem notes: none worth recording. Two small process slips: the backend and reviewer agents ended HANDOFF: success without a payload (I wrote the channel files from their messages), and I dispatched the scribe before handling that.

Suggested ticket changes: none. Merge order: 263 and 265 are already on main, so no rebase conflict is expected. Plugin version is 0.16.39 (0.16.38 on main).

Merge request follows after the merge approval.
