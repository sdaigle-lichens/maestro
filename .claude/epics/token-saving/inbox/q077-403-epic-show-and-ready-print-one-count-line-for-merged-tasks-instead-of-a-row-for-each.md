# Question q077: 403-epic-show-and-ready-print-one-count-line-for-merged-tasks-instead-of-a-row-for-each.md

- Task: 403-epic-show-and-ready-print-one-count-line-for-merged-tasks-instead-of-a-row-for-each.md
- Question file: .claude/maestro-tasks/notes/403-epic-show-and-ready-print-one-count-line-for-merged-tasks-instead-of-a-row-for-each.question.md
- Written: 2026-12-26T03:28:02.751Z
- From session: token-saving-403

# 403: please run the runtime refresh on the host (land-the-task step 5)

Task 403 is done: every planned step is finished, the cold review and the final review passed, and the affected tests are green. The plugin change touches `maestro-epic.cjs` and its generated lib. The container cannot write the `.claude/scripts` copies, so `parity.test.ts` fails on 2 tests, both stale-copy failures.

**What I need:** please have this run on the HOST, exactly as written:

```
! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-403 refresh:runtime
```

The `--dir` matters: a plain `pnpm refresh:runtime` would refresh the main checkout instead of this worktree.

**After you reply that it ran:** I re-run the parity test and the affected tests. Then I ask for the commit approval for branch task-403 (11 files: epics.ts, plugin-entries/maestro-epic.ts, maestro-epic.cjs and its lib, the maestro-manager SKILL.md, plugin.json 0.16.159, epic-fold-403.test.ts, the task-queue and plugin-libs-parity skills, and their scribe-output files), plus whatever the refresh writes.

**If there is no answer:** I wait. I will not commit with parity red.

Version note: plugin.json is at 0.16.159, one patch bump over the base's 0.16.158. If 404 or 405 merges first, the host should apply the next patch number in the merge turn.
