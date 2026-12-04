# Report r085: 228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md

- Task: 228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md
- Written: 2026-12-04T23:26:00.039Z
- From session: containerized-workers-228

Done report for task 228.

Commit: a355bd385b9ea023a2ee9f05a5f46b328a1b5f1c on task-228 (on top of c876333). Worktree clean.

Verification: just verify in the worktree on this commit exited 0: lint, check, typecheck and test green (turbo cache hit on identical inputs); full suite 284 of 284 files, 5715 passed, 14 expected fail, 6 skipped. Parity test passes. Plugin 0.16.15, libs regenerated and mirrors refreshed.

Delivered: Write/Edit/MultiEdit judged by target path only; Bash/REPL judged as before plus a script run through an interpreter is read and judged; the real epic CLI is trusted only by byte identity from the guard's own folder; comment stripping by extension and fail closed (CR, U+2028, U+2029, backtick, triple quote, heredoc, continuation leave text whole); approve and approval-escalate refuse unless the session is the epic's recorded manager session.

Known limits (pinned in tests and the concept skills): a command built from pieces; code a test runner executes without naming its file; a script run directly rather than through an interpreter; a script path containing a dollar sign; fail-before-fix of the later round tests was not proven against c876333.

Merge: host command follows in the Merge request.
