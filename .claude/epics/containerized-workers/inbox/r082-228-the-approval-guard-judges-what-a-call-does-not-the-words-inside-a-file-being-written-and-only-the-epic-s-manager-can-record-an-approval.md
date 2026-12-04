# Report r082: 228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md

- Task: 228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md
- Written: 2026-12-04T23:02:42.226Z
- From session: containerized-workers-228

Blocked again on tests for task 228 (same route: the test agent cannot write test files; please write them in the worktree /Users/samueldaigle/Documents/gits/maestro-task-228, uncommitted).

Round 3 of the loop-back: the reviewer found two more bypasses. The backend fixed both in apps/maestro/src/core/approval-guard.ts (the real CLI is trusted only from the guard's own folder, its parent and lib sibling, never from project ancestors; comment stripping is by file extension, js/ts family and py only, nothing stripped for perl, ruby, php or unknown). Plugin 0.16.14, libs regenerated.

Please add to approval-guard-228-real-cli.test.ts (or a new small 228 file): (1) a lookalike of the CLI file name with a direct manager-only call at the project root, scripts/ and lib/ of a temp project is refused from Bash and REPL; (2) a byte-identical copy elsewhere is judged; (3) perl, ruby and php scripts with a multi-line double-quoted string containing a line that starts with a comment marker and holds a manager-only call are refused; (4) comment-only lines stay allowed in js/ts and py files, and are not stripped for perl/ruby/php or a file with no extension. Full list in .claude/channels/task-228/test/backend.1.md. Build fixture text from pieces.

Reply when they are in; the host will need pnpm refresh:runtime for 0.16.14 (I will ask the user).
