# Report r080: 228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md

- Task: 228-the-approval-guard-judges-what-a-call-does-not-the-words-inside-a-file-being-written-and-only-the-epic-s-manager-can-record-an-approval.md
- Written: 2026-12-04T22:39:24.901Z
- From session: containerized-workers-228

Blocked again: need the manager to write one regression test for task 228 (same route as before; the test agent has no direct Write tool and its REPL write of a test file was refused by the live guard).

Why: after the host refreshed the mirrors, the new guard blocked every worker command that runs the epic CLI file through node, because the file rule judged the CLI's own source text as a run. The backend fixed it (guard source, plugin 0.16.12, libs regenerated, concept skills updated; uncommitted in /Users/samueldaigle/Documents/gits/maestro-task-228 on top of c876333; the host has now refreshed the mirrors to 0.16.12). The existing 228 tests never read the real CLI file, so a regression test is needed.

Please add, in the worktree (do not commit), a test in apps/maestro/test/core/approval-guard-228.test.ts or a small new 228 file, that uses the REAL plugins/maestro/scripts/maestro-epic.cjs: (1) the real CLI file run through node with read-only subcommands is allowed in Bash and REPL; (2) a real manager-only run on the command line and inside a script file is still refused; (3) a script whose only mention is a comment or block comment is allowed; (4) the CLI's own text read as a script yields no hit. See the backend payload at .claude/channels/task-228/test/backend.1.md for details. Build fixture text from pieces so no single string spells the CLI name next to a manager-only word.

Reply when it is in; I will resume the test agent to format, run it, and run the full suite. Note: verify-slot.test.ts had one flaky ENOTEMPTY cleanup failure in a full run (passes alone 13/13), unrelated.
