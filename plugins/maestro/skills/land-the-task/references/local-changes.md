# Local changes at the merge

Read from `land-the-task` (step 9) when `merge-plan` prints a `CHOOSE` or `STASH` line, or a `set-aside`, `restore`, `remove-copy`, `commit` or `restore-stash` step. Names such as `<WT>`, `<STATUS>` and `<EPIC>` are its step 0 table.

- A `CHOOSE <path>` line is an untracked file the branch also adds with different content, which a
  stash cannot give back over the branch's copy, so it has no steps: put the two options in the
  `BLOCKER` line to the user, run neither, and plan again after they choose.
- `restore`, `remove-copy`, `commit`: changes identical to the branch's copy, copies of the branch's
  new files, files new in this checkout.
- `set-aside`: differing local changes go into the stash named on the `STASH` line
  (`maestro-merge-<BRANCH>`).
- A Docker worker's `docker-merge` exclusion (`388`): with changes to set aside it ends in
  `--set-aside <path>...` and sets them aside, merges and restores them in that one command, so the plan
  prints no `set-aside` or `restore-stash` step for it. Run no git step around it; on a restore conflict
  it keeps the stash and names it, as below.
- `restore-stash`: puts the set-aside changes back. On a conflict git keeps the stash: name it
  (`git -C <ROOT> stash list`) to the user and stop. Never drop it.

Before the skill ends, a stash made for the merge has either been restored or been named to the user
(its `maestro-merge-<BRANCH>` name and the file it holds). Never end with an unreported stash.
