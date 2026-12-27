# Question q085: 412-the-manager-skill-is-a-core-of-at-most-14-000-characters-that-survives-compaction-with-its-procedures-in-reference-files.md

- Task: 412-the-manager-skill-is-a-core-of-at-most-14-000-characters-that-survives-compaction-with-its-procedures-in-reference-files.md
- Question file: .claude/maestro-tasks/notes/412-the-manager-skill-is-a-core-of-at-most-14-000-characters-that-survives-compaction-with-its-procedures-in-reference-files.question.md
- Written: 2026-12-27T11:31:52.517Z
- From session: token-saving-412

# 412: host refresh before the commit

**What I need:** please have this run on the host (land-the-task step 5; a container cannot write .claude/scripts):

    ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-412 refresh:runtime

and tell me when it has run.

**Why:** the change edits plugins/maestro/scripts/maestro-epic.cjs and maestro-task-status.cjs (message text only). Their .claude/scripts mirrors are stale, so parity.test.ts and worktree-merge.test.ts (byte-identity) fail until the refresh runs. Every other affected test passes.

**What I do next:** once it has run, I re-run the parity test and the affected tests, then request the commit approval.

**Otherwise:** I wait. I won't commit with the mirrors stale, because the parity test would stay red.

**Version note for the merge turn:** plugin.json was bumped as a patch, 0.16.163 → 0.16.164, from the base 872ba51d. If the default branch has moved past 0.16.163 by the merge turn, the host applies the version rule there (one patch above the default branch's version).
