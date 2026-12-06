# Report r011: 248-the-manager-closes-a-finished-worker-itself-instead-of-failing-in-the-sandbox.md

- Task: 248-the-manager-closes-a-finished-worker-itself-instead-of-failing-in-the-sandbox.md
- Written: 2026-12-06T14:33:17.058Z
- From session: manager-worker-messaging-248

Approval request: commit for 248-the-manager-closes-a-finished-worker-itself-instead-of-failing-in-the-sandbox.md

Stop: commit. Commit: bd134574ccdf6588ea652030b747f2f2f1cf872b. Review file: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/248-the-manager-closes-a-finished-worker-itself-instead-of-failing-in-the-sandbox.review.md

Proposed commit message (on task-248, in /Users/samueldaigle/Documents/gits/maestro-task-248):
feat(plugin): the manager closes a finished worker itself instead of failing in the sandbox

Verified: full suite green on this tree (296 files; 5908 passed, 14 expected fail, 6 skipped), parity 44/44, lint, check and typecheck exit 0. Reviewer SUCCESS, manager review on-track (m003), manager direction (permissionsAdded and uninstall in both installers) carried out.

Files: the whole working tree of task-248: install.ts, uninstall.ts, maestro-install.js, maestro-uninstall.js, maestro-task-status.cjs and its .claude/scripts mirror, maestro-manager / maestro-install / maestro-update SKILL.md and sandbox.md, installing-maestro concept skill and scribe-output ast, .claude/maestro.json (runtimeVersion), tests, plugin.json 0.16.22.

Next, after this commit: rebase onto host main 9150c65, take plugin 0.16.23, ask the user to run pnpm refresh:runtime on the host, re-verify, then the done report and a merge request.
