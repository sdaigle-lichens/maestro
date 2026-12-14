# 315 — approval request: THROWAWAY live-check commits only

These commit and merge stops at 038b254aaa312364ee9985deeb67380b7cf95601 are ONLY for the ticket's live precondition check. They do not approve any implementation commit; that one will get its own fresh request.

## Changed
Nothing yet. No code written.

## Did
- @backend: attempted the live check; the commit gate refused the first throwaway commit (no approval recorded).

## Deviations from the ticket
None.

## Proposed commit (throwaway)
1. On a detached HEAD at 038b254a: `git commit --allow-empty -m 'throwaway: 315 live-check side commit'` (side commit S).
2. Detached at 038b254a again: `git merge --no-ff S` (merge commit M, two parents).
3. Run the 218 helper exactly as listed in sandbox.excludedCommands: `maestro-advance-branch.cjs --task 315 --worktree /home/superadmin/gits/maestro-task-315`, expecting task-315 to fast-forward to M.
4. Record before/after `git rev-parse task-315`, then reset task-315 back to 038b254a so no throwaway commit stays on the branch.

## Merge plan (throwaway)
The detached `git merge --no-ff S` in step 2 is the only "merge" this covers. No merge into the default branch.

## Verified
Commit 038b254a (= main); nothing run on it for this task; full verification left to the landing.
