# Report r083: 228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md

- Task: 228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md
- Written: 2026-12-04T23:10:10.055Z
- From session: containerized-workers-228

Blocked again on tests for task 228 (same route: the test agent cannot write test files; please write them in the worktree /Users/samueldaigle/Documents/gits/maestro-task-228, uncommitted).

Round 4: the reviewer found one more bypass: the comment stripping treated only a newline as a line end, but JS ends a line comment at a lone carriage return and at the Unicode line and paragraph separators (code points 2028, 2029), Python at a lone CR. The backend made the stripping fail closed (text with any of those is judged whole), plugin 0.16.15, libs regenerated.

Please add to approval-guard-228-real-cli.test.ts: (1) js/cjs/mjs/ts: comment, lone CR, manager-only call is refused from Bash and REPL; same with 2028 and 2029; (2) py with CR and with 2028 refused; (3) plain LF comment-only js and py files stay allowed; (4) a CRLF comment-only file showing a manager-only command line is now judged (command), and null when it has no manager-only words; (5) vertical tab, form feed, NEL do not change the verdict. Details in .claude/channels/task-228/test/backend.1.md. Build fixture text from pieces; write the separators with String.fromCharCode.

Reply when they are in; the host will need pnpm refresh:runtime for 0.16.15 (I will ask the user).
