# Report r307: 330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md

- Task: 330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md
- Written: 2026-12-17T18:24:40.994Z
- From session: containerized-workers-330

Done report: task 330 (330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md)

Outcome: done; committed 9c50fd86341af22b6f99591462692c17d8cc07f8 on task-330 (parent fa490328), with the user's recorded commit answer.
What was run on it: typecheck green; 10 affected test files 396 passed / 1 skipped (finish-worker-exempt-330, docker-merge-289, landing-212, worker-close-280, close-worker-cli-280, worktree-teardown-284, protected-copy-docker-324, protected-copy-floor-319, sandbox-allow-script, workers-cache-allow-248); parity.test.ts 44/44 after the user's host refresh:runtime. Full verification left to the landing (the tested run in the merge turn).

p063 real cause: merge-plan and the container's done text pointed a Docker task at the host-only `merge`, never at the `docker-merge` exclusion. The manager ran `merge` in its sandbox, which hides the user's recorded answers under HOME, so a host-run-change branch refused although approval-check (outside the sandbox) printed APPROVED. Fix: merge-plan prints docker-merge (its own plain step when the exclusion is set up, part of the user's ! line otherwise); a sandboxed merge of a Docker task refuses and names docker-merge; docker-merge still refuses an unanswered host-run-change branch (new direct test); a host worker's merge stays a ! line (test).
close-worker: pane id is now w<alnum>:p<alnum> (wR:p3M closes); focused, all, bare number, empty and malformed are still refused (tests).
finish-worker: a new pinned sandbox-exempt form (maestro-epic.cjs --project <main> finish-worker *), written by the installer. It runs git only (worktree remove without --force, branch -d), never the teardown, and refuses an unrecorded worker, a host worker, an unmerged task, a dirty worktree or one that isn't the task's own (tests).
Skills: maestro-manager merge and clean-up sections name these as the manager's own steps and say what still goes to the user; workers-and-landing updated (3.27).

ACTION FOR THE USER after the merge: update the maestro plugin to 0.16.106 and run /maestro-update. PINNED_COMMANDS_MIN_VERSION is now 0.16.106, so until then every pinned command falls back to a ! line (manager-accepted, m079 note).
Open item: .claude/settings.json in the worktree still holds the hook block the host refresh re-added (not committed; task 290 removed it). The user restores it: ! git -C /Users/samueldaigle/Documents/gits/maestro-task-330 restore .claude/settings.json. Until then the worktree is dirty, and finish-worker will refuse to remove it.
Host check (acceptance criterion): still to be seen: the next merged Docker worker in this epic should be merged, closed and cleaned up by the manager with no ! command except an approval question. This task's own merge is the first chance.
Post-mortem: p068 (approval guard denied a REPL script whose brief text quoted the approvals folder path; a false positive on prose).
Suggested ticket changes: guard-design's exclusion list should name finish-worker (the scribe left it, out of this task's files); consider why refresh:runtime re-adds settings.json hooks when the installed plugin is older than the runtime.
Version rule for the merge turn: every change under plugins/maestro bumps plugin.json patch; this branch is at 0.16.106. Re-check it against the default branch's version at merge time.
