[manager message] Your merge turn (327). This is the manager's message, never the user's approval.

Main moved: task 324 merged (plugin 0.16.100 on main now). Expect conflicts in plugins/maestro/.claude-plugin/plugin.json, the rebuilt libs, the .claude/scripts mirrors and possibly skills shared with 324.

1. Get the commit approval for your branch's current commit (git rev-parse HEAD in your worktree; 9ca7a6d9).
2. Merge the handed commit, never rebase, with exactly this command, alone in the call:
   git -C /Users/samueldaigle/Documents/gits/maestro-task-327 merge 94df9cd3aaa8536cb9d6394857dbbdef2da3c76e
   On a conflict, resolve it in your worktree and run git commit: the same commit approval covers it. Re-bump plugin.json above main's 0.16.100 (patch: 0.16.101), rebuild the plugin libs, and ask for the host refresh:runtime again (as a question), then re-run parity.
3. Run the project's full suite:
   node .claude/scripts/maestro-task-status.cjs tested 327-the-epic-manager-closes-a-merged-docker-worker-s-pane-itself-because-close-worker-can-read-the-host-launch-record-from-the-manager-s-sandbox.md --base 94df9cd3aaa8536cb9d6394857dbbdef2da3c76e
4. When it is green, ask for the merge approval for the new commit (--suite green) and send your Merge request.
