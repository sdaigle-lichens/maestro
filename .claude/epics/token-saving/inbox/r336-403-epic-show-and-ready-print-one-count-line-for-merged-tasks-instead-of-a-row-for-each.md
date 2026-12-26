# Report r336: 403-epic-show-and-ready-print-one-count-line-for-merged-tasks-instead-of-a-row-for-each.md

- Task: 403-epic-show-and-ready-print-one-count-line-for-merged-tasks-instead-of-a-row-for-each.md
- Written: 2026-12-26T21:34:30.369Z
- From session: token-saving-403

# 403: full suite RED in the merge turn (my change broke an existing test)

**Commit:** 6f095fd8da79b89951bb233852dea29adb22fb7e on task-403. It contains main's 1391af96 (merge c805d822) and the 0.16.161 stamp commit.

**Run:** `maestro-task-status.cjs tested --base 1391af967eb2430728a8cb899ccf0174024dced2` (`pnpm verify`), recorded RED. 1 failed and 11,319 passed (13 expected fail, 21 skipped) across 509 files. Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261226T213412.log

**Failure:** `apps/maestro/test/core/worker-prune-docker-180.test.ts:656`, in "installed launcher (180) > finish-worker through the installed maestro-epic.cjs (180) > finishing a worker drops its pane from show and keeps the record":
`expected show.stdout to contain 'finished:  e1-177 (session stopped)'`

**Cause (kind: worker-broke):** 403 changed `show` so that by default it prints the number of finished workers, and their names only with `--all`, as the ticket requires. This older test checks the default `show` for a finished worker's name. The affected tests I ran before covered the epic and epics tests, not this worker-prune file, so I missed it.

**Proposed fix (one attempt, in the test only):** have the assertion at line 656 call `show <slug> --all`, the documented way to list names, or check the new count line by default. It stays as strict as before: it still proves the finished worker is recorded and its pane is dropped. I will also grep the other tests for `finished:  ` against a default `show`/`ready`, fix any other hit the same way, and run those files and the type check before running `tested` again.

full verification: RED on it (recorded). I approve and merge nothing until you route this.
