# Report r041: 337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.md

- Task: 337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.md
- Written: 2026-12-18T00:48:22.827Z
- From session: token-saving-337

Approval request: commit stop for 337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.md (merge turn, step 1)

Stop: commit. Commit: 51f407efa100a005cebb208541b7794e67871671 (the task branch's current tip, task-337, worktree /Users/samueldaigle/Documents/gits/maestro-task-337).
Review file: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.review.md

This is the commit that holds the work the user approved at a7cd1840. Under this approval I will run, alone in its call:
  git -C /Users/samueldaigle/Documents/gits/maestro-task-337 merge 00a23b2c18987304fe11d9c25ac0af09dd514035
Then I will bump plugins/maestro/.claude-plugin/plugin.json one patch above what 00a23b2c holds (task 340 may hold 0.16.113), commit that on task-337, and run tested --base 00a23b2c.

Verified on 51f407efa100a005cebb208541b7794e67871671: just typecheck passed; 96 of 96 affected tests passed. Full verification left to the landing (the tested run that comes next).
