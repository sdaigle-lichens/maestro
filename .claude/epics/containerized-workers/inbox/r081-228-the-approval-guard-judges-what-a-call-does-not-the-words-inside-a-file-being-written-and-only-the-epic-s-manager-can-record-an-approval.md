# Report r081: 228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md

- Task: 228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md
- Written: 2026-12-04T22:49:18.279Z
- From session: containerized-workers-228

Blocked again on tests for task 228 (same route: the test agent cannot write test files; please write them in the worktree /Users/samueldaigle/Documents/gits/maestro-task-228, uncommitted).

Round 2 of the loop-back: the reviewer failed the previous fix with two real bypasses (a script named like the epic CLI was skipped by name; the comment stripping could be fooled by comment markers inside strings). The backend fixed both in apps/maestro/src/core/approval-guard.ts (only the real CLI is skipped, by identity read from the guard's own folder; stripping is fail-closed), plugin 0.16.13, libs regenerated, concept skills updated. Uncommitted on top of c876333, with the earlier mirrors and your approval-guard-228-real-cli.test.ts.

Please add to approval-guard-228-real-cli.test.ts (or a new small 228 file): (1) a script named like the CLI with DIFFERENT content that really runs a manager-only library call is refused from Bash and from REPL; (2) the real CLI and a byte-identical copy stay allowed with read-only subcommands; (3) the string-literal block-comment trick (slash-star in one string, real call, star-slash in another) is refused; (4) a real call on a line starting with a comment marker inside an executed template literal is refused; (5) a script whose only mention is a comment line or a block comment opening a line is allowed, and the same script with a backtick added is judged whole (fail-closed); (6) reword the existing test 'a copy of the real CLI under the same file name ... is not judged' to say identical content. The full list is in .claude/channels/task-228/test/backend.1.md. Build fixture text from pieces.

Reply when they are in; I will resume the test agent to run them and the full suite, then the reviewer re-reviews. The host will also need pnpm refresh:runtime for 0.16.13 (I will ask the user).
