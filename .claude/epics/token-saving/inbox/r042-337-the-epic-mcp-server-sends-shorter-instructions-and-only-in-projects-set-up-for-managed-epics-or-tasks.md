# Report r042: 337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.md

- Task: 337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.md
- Written: 2026-12-18T00:49:15.081Z
- From session: token-saving-337

Approval request: commit stop for 337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.md (merge turn, version bump)

Stop: commit. Commit (HEAD before the bump): d4a8f39f5b42beb387a4297afea83e20951e7c54. That is the merge of 00a23b2c18987304fe11d9c25ac0af09dd514035 into task-337, with no conflict.
Review file: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/337-the-epic-mcp-server-sends-shorter-instructions-and-only-in-projects-set-up-for-managed-epics-or-tasks.review.md

The merge left plugins/maestro/.claude-plugin/plugin.json at 0.16.113, the same as main, so there was no conflict to carry the bump. Proposed commit, changing that one line only:
  chore(maestro): bump plugin to 0.16.114 for task 337

  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Change: "version": "0.16.113" -> "0.16.114" (patch, per .claude/rules/plugin-publishing.md).

After the commit: tested --base 00a23b2c18987304fe11d9c25ac0af09dd514035 (the full suite), then the merge approval request.
Verified so far: 51f407efa100a005cebb208541b7794e67871671 had a passing type check and 96 of 96 affected tests. Full verification left to the landing (the tested run, after this commit).
