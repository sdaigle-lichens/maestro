# Report r008: 222-a-host-epic-worker-can-be-prepared-and-launched-in-a-project-installed-in-ignored-mode.md

- Task: 222-a-host-epic-worker-can-be-prepared-and-launched-in-a-project-installed-in-ignored-mode.md
- Written: 2026-12-13T13:04:07.471Z
- From session: host-workers-222

Outcome: task 222 done; ignored-mode worker worktree follow-ups from 244 implemented.

Commit: d3edf422 on task-222 (rebased onto main 669dec1c; plugin 0.16.64, since 239 took 0.16.63).
Run on it: `tested --base 669dec1c` (pnpm verify, the project's full verification), run by the user on
the host: VERIFY PASSED. Full verification green on it. (The same run inside the sandbox failed only on
worktree-broken-registration-281.test.ts, which writes /tmp/maestro-recover-task-281 and the sandbox
denies; not this task's code.)

Findings / decisions:
- Links into the main checkout are re-pointed at the worktree (absolute stays absolute, relative stays
  relative); outside-repo links kept; re-run repairs a link an earlier prepare copied as is.
- Dangling link: NOT copied printed on every run, never "is ready" without it.
- agent-forks.json and concept-skills.json: not copied, no worker session reads them. No queue or epic
  record copied (tested).
- `ready` and maestro-manager step 4.0 name worker-worktree as the only ignored-mode launch path.
- Docker: no failure in the code; prepare step covered by a test, no real container run.
- 1 MiB `git ls-files` test: apps/maestro/test/core/worker-worktree-222.test.ts, describe
  "a runtime listing over 1 MiB (222)".
- Item 4 live session: NOT RECORDED. The sandbox has no claude binary; exact host steps are in
  .claude/maestro-tasks/notes/222-ignored-mode-worker-notes.md.
- Known limits: project folder below the git top level out of scope; a nested .claude folder already in
  the worktree is skipped on re-run, so an old as-is link inside it is not repaired.

Post-mortem items: p005 (test agent ended a passing run with an unrouted label), p006 (leftover
.git/config.lock placeholder).

Suggested ticket: worktree-broken-registration-281.test.ts hardcodes /tmp, so it fails under any
sandboxed run; move it to the test temp dir.
