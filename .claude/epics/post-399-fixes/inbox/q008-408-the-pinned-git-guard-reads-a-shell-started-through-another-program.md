# Question q008: 408-the-pinned-git-guard-reads-a-shell-started-through-another-program.md

- Task: 408-the-pinned-git-guard-reads-a-shell-started-through-another-program.md
- Question file: .claude/maestro-tasks/notes/408-merge-turn-host-commands.question.md
- Written: 2026-12-26T22:33:29.376Z
- From session: post-399-fixes-408

# 408 merge turn: host commands needed (one go, task-408 worktree only)

The merge of a0a352e4 into task-408 is in progress, not yet committed. Its only conflict is scribe-output/guard-design.ast.json. The container's code-graph (0.3.76) refuses to regenerate that file: "guard-design.ast.json was written by code-graph@0.3.78, newer than the running code-graph@0.3.76; left unchanged." The file currently holds main's side.

Done in the container: plugin.json set to 0.16.162, and just plugin-libs rebuilt the libs. The auto-merged maestro-epic.cjs bundle differed from the rebuild by one line, which is now fixed. The .claude/scripts/lib/maestro-epic.cjs mirror is read-only here and stale, and the version stamps in .claude/maestro.json / .claude/agent-forks.json need 0.16.162.

Please have the user run these on the host, in this order:

    ! cd /Users/samuel-d/Documents/gits/maestro-task-408 && node "<host code-graph plugin root>/scripts/code-graph.cjs" extract guard-design
    ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-408 refresh:runtime

(<host code-graph plugin root> is the host's installed code-graph plugin, 0.3.78 or newer: the scribe skill's ${CLAUDE_PLUGIN_ROOT}.) Neither command commits anything. Afterwards I stage the regenerated file, the mirror and the stamps, run the parity test, commit the merge under the fe190829 commit approval, then run tested --base a0a352e4.
