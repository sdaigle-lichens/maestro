# The one merge judged as a commit stop (`297`)

The landing gate asks for a merge record for every `git merge`, with one exception: a recorded, unfinished worker (Docker, or host since `315`), in its merge turn, merging the handed default-branch commit into its own task branch. That step makes a commit on the task branch, so it needs the commit record for the branch's current commit. The rule is `apps/maestro/src/core/merge-turn-gate.ts`, in two pure halves:

- `parseHandedMerge` matches the raw command text: one Bash call holding only `git -C <absolute folder> merge <full commit id>`, with at most `--no-ff` and `--no-edit`. It does not use `shell-commands.ts`, which leaves variables and globs as written and drops output redirections. `-C` is required, so the folder is judged from the text and not from a reported working directory.
- `decideHandedMerge` compares facts: container, the turn's task and commit, the folder against the task's own worktree (never the main checkout, by real path and by git directory), the branch HEAD is on, that git resolves the id to itself, no `refs/replace/` ref, and no git setting that changes a plain merge (`branch.<task>.mergeOptions`, `pull.twohead`, `merge.default`). A fact that cannot be read is null and never passes.

The hook (`landingVerdict`) only supplies the git runner, the epic's turn and the session's task, and only for a call whose single landing stop is a merge. It replaces the stop it looks up, so a commit record is never read for a merge stop. A refused merge in the turn names the one accepted command.

## Stale view: the turn comes from files (`385`, `386`)

A container can show an old `state.json` (`221`), and the turn changes while a worker runs. On a stale view `mergeTurnOf` never reads `state.json`:

- The turn is the newest valid `.merge-turns/<seq>-<task>-<base>` name the host wrote (`merge-turn-files.ts`), compared as before. `seq` is max+1 under the state lock, never a clock. The data is the name of an empty file; a malformed name is ignored.
- No file, a `released` tombstone (`--release`, `finish-worker`), a tie, another task or another commit gives no turn: the merge stays refused, and the refusal asks the manager for the turn. It names `--resume` only for a host plugin older than those files, which so still fails closed.
- Approval records are read the same way, newest numbered file only (`approval-record-files.ts`): a tie, a name outside the grammar, a link or an oversize file is malformed (never an older name). A container that finds only the legacy `<stop>.json` answers `older-host` (not approved). Record grammar: `workers-and-landing`'s `approval-records.md`.
- Host commands keep reading `state.json`.

## Host worker (`315`)

The same exception for a host worker's task (`isHostTaskWorker`: recorded, unfinished, merge runtime host). The Linux sandbox cannot set `refs/heads/task-NNN`, so the worker may be on the branch OR on a HEAD detached exactly at its branch's tip (`headCommit === branchTip`, both read by git in the task's own worktree). The branch then moves by the `218` advance-branch helper, a fast-forward. A host worker's approvals stay the user's: `approvalRoute` is `manager-judges` only for a container.

## Limits

- A worker can write the epic's `state.json`, or create a `.merge-turns/` name (read only on its own stale view), so it can forge the turn. A turn file left for a task merged with no later claim is the same case. At most this lets it merge some commit into its own task branch, which its commit approval already lets it fill with anything. It never reaches the merge stop: landing still needs the merge record for the new commit.
- A conflict is finished with `git commit` (HEAD has not moved, so the same record covers it); `git merge --continue` stays a merge stop.
- A custom merge driver named in `.gitattributes` and a `pre-merge-commit` hook still take part in that merge: projects use both (lockfiles), and their effect stays on the worker's own branch.
- A worktree folder whose path holds both a single quote and a character that expands in double quotes has no accepted spelling.
