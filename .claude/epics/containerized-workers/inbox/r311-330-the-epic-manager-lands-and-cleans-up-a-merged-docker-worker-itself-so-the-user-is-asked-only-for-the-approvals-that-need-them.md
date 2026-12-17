# Report r311: 330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md

- Task: 330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md
- Written: 2026-12-17T18:32:56.875Z
- From session: containerized-workers-330

Approval request: merge stop for task 330 (330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md), on task-330's tip f72862bcdbaf193e7a09f3501d6b2ccba2cacd28 (9c50fd86 + merge of the handed base ce82511a + the routed pin fix).

The full verification is GREEN on it: `tested --base ce82511a` ran pnpm verify on f72862bc and exited 0 (log /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261217T183248.log). The previous red run (r309) was the stale 189 pin, now fixed.
The branch changes host-run files (.claude/scripts mirrors, .claude/skills, .claude/maestro.json runtimeVersion, plugin source), so per the user-only list the merge needs the user's recorded answer (host-run-change).
Merge plan: the manager runs merge-plan for this task. With this task's own change, a Docker task's step is docker-merge. The installed plugin's protected copy is still 0.16.101, though, so expect that step to come as the user's `!` line this time. The no-`!` manager merge applies only after the plugin is updated to 0.16.106.
After the merge: the user updates the plugin to 0.16.106 and runs /maestro-update. The user also restores the worktree's .claude/settings.json (`! git -C /Users/samueldaigle/Documents/gits/maestro-task-330 restore .claude/settings.json`), since finish-worker refuses a dirty worktree.
