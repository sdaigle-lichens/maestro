# Report r102: 237-a-docker-worker-really-runs-without-the-approval-guard-s-text-checks-proven-live-in-a-container-and-a-guard-refusal-says-why-the-container-s-protections-did-not-count.md

- Task: 237-a-docker-worker-really-runs-without-the-approval-guard-s-text-checks-proven-live-in-a-container-and-a-guard-refusal-says-why-the-container-s-protections-did-not-count.md
- Written: 2026-12-05T22:18:09.945Z
- From session: containerized-workers-237

Outcome: task 237 is done and committed on task-237 at b49d0db (work commit 81a4c77, mirror refresh b49d0db). Not merged.

Verified: commit b49d0db, full maestro suite 5916 tests, 0 failed (parity test included, after the user ran pnpm refresh:runtime on the host); lint, check and typecheck pass.

Criterion 1 is NOT met: the 233 cause could not be reproduced (that container was gone), so it is recorded as 'most likely cause, not reproduced', for the user to accept. The most likely cause: the launcher mounted the approvals folder only when manager_approval or approvals_in_manager was on, so with both off the folder was missing and the text checks stayed on. A container from plugin 0.16.16 or older gives the same refusal.

What changed: the launcher always mounts the approvals folder read-only in a Docker worker; containerProtections reports which check failed (approvals folder or signing key) and why; Bash, Monitor and REPL refusals given while the text checks are on in a container name the reason. The shortcut that skips the text checks needs MAESTRO_WORKER_RUNTIME=docker AND the file protections, so the flag can only keep them on. Plugin 0.16.19, libs regenerated, concept skills task-queue 4.25 and maestro-architecture 1.77 updated.
Live check (this container): a REPL snippet and a shell command that start a process with a run-time-built command were allowed; a write beside the approvals and a read of the signing key were refused; a writable or missing approvals folder (scratch HOME) kept the text checks on and named the failed check. Recorded in the review file.

Post-mortem notes: (1) the first backend round left the host weakened (shortcut ran without checking for a container worker); the test step caught it, one loop-back. (2) A scribe REPL script naming the approvals folder was refused by the guard; the orchestrator applied the four skill edits itself. (3) Subagents ended with non-exact labels (backend -> test, bare FAIL) and the reviewer wrote no channel payload; each needed a resume or a hand-written channel file.

Suggested ticket changes: none. Host steps after the merge: relaunch Docker workers (no image rebuild). Task 234 is unblocked once this merges.
