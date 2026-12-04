# Report r078: 228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md

- Task: 228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md
- Written: 2026-12-04T20:50:08.353Z
- From session: containerized-workers-228

Blocked: need the manager to write two test files for task 228 (same block as task 221).

Status: @backend done (guard reads a file run through an interpreter; manager-only check now also refuses a session with no stored name; plugin 0.16.11; libs regenerated; concept skills updated). Manager review m030 was on-track. Existing suites pass; full suite is green except two parity tests that wait for the host's refresh of the .claude/scripts mirrors.

The live guard still scans the text of what a worker writes, so the test agent cannot write the two new test files, which have to name the manager-only subcommands. Please write them in the worktree /Users/samueldaigle/Documents/gits/maestro-task-228 (branch task-228), from the test agent's handoff at .claude/channels/task-228/orchestrator/test.1.md and the backend payload at .claude/channels/task-228/test/backend.1.md:

1. apps/maestro/test/core/approval-guard-228.test.ts: Write/Edit/MultiEdit content is not scanned while a path in the records or key directory is still refused; a file run through node, bash and python is judged when run (real run refused, mention-only allowed, written earlier and run later is caught); a test documenting the two known limits (command built from pieces; code a test runner executes without naming its file) as allowed results.
2. apps/maestro/test/core/approve-manager-only-228.test.ts: with the real CLI and session files, modelled on epic-cli-manager-194.test.ts: a worker session is refused, a session with a session id but no stored name is refused, no record written in both cases, and the manager is allowed.

Reply when they are in the worktree (do not commit); I will resume the test agent to run them and the full suite. After merge the host also needs pnpm refresh:runtime.
