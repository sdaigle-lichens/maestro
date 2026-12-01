## Goal

Round 2. This round checks only that the redirect (m007) was addressed.

Redirect note, quoted: "the user's pull of the merged PR must not be blocked or conflicted by the pr-opened record. The brief instead has the user discard status.json with git checkout."

## Deviations

1. **"No step tells the user to discard, restore or git checkout status.json."** Addressed. That prose is removed from `land-the-task-with-pr` and the manager's "A pull request was merged" section. Both now say never to discard, restore or hand-resolve `status.json`. A grep of the skills and template for `checkout --` finds nothing.
2. **"The pr-opened record is already committed on the default branch by the time the user pulls."** Addressed.
   - `maestro-task-status.cjs land-result … pr-opened <url> --head <sha> --commit-record` now also commits the tracker as one local `chore: record the pull request of <task>` commit on the default branch. It is never pushed and is pathspec-limited to the tracker, so other staged or unstaged files are untouched.
   - It follows 192: Maestro state paths are neither `never_commit_paths` nor `auto_commit_paths`.
   - The skill's push question covers this commit, so there is no separate prompt. `land-the-task`'s "Landed some other way" paragraph also passes `--commit-record`.
   - If the main checkout is not on the default branch, it commits nothing, keeps the record and names the command to re-run after `switch-back`.
3. **"The flow never requires hand-resolving status.json. A test or scripted check shows it."** Addressed by `apps/maestro/test/core/pr-record-193.test.ts`, which uses a real bare origin with the PR merged on the remote (merge commit and squash).
   - After the commit, the tracker has no local change.
   - A plain `git pull` succeeds, leaves the tree clean and keeps the `pr-opened` record.
   - `mark-merged` (or `--merged-as <sha>` for a squash) unblocks the dependent. The worktree and branch survive.
   - Further tests cover the off-default-branch note and that only the tracker is committed.
   - `pr-plan` is tested for ready, missing-skill and missing-base.

Not changed: `mark-merged` removing the worktree and branch (out of scope per the verdict).

## Decisions

- The record commit stays local on the default branch; the user's pull then fast-forwards or merges around it.

## Touches

- `plugins/maestro/scripts/maestro-task-status.cjs` (`--commit-record`)
- `land-the-task-with-pr/SKILL.md`, `land-the-task/SKILL.md`, `maestro-manager/SKILL.md` (PR section only)
- `apps/maestro/test/core/pr-record-193.test.ts` (new)

## Sibling impact

None new. `merge` and `rebase` (209) are untouched.

## Questions

- A later pulled commit that also changes `status.json` is merged textually by git; this is not tested. Is that acceptable?
- The `--commit-record` commit is local only, so the manager's pull happens in the main checkout. Is that the flow you want?
