# Report r202: 297-in-its-merge-turn-a-docker-worker-can-bring-the-handed-default-branch-commit-into-its-own-branch-under-its-commit-approval.md

- Task: 297-in-its-merge-turn-a-docker-worker-can-bring-the-handed-default-branch-commit-into-its-own-branch-under-its-commit-approval.md
- Written: 2026-12-12T18:40:08.265Z

# Done: 297 a Docker worker can merge the handed commit in its merge turn under its commit approval

Outcome: done and merged into the local `main` as 61b1ebba (change a0b1a23a, `main` with 296 taken in by 5437d267). Not pushed. Plugin 0.16.57.

Verified: `just verify` (lint, check, typecheck, full suite) passed in the task worktree on 5437d267 before the merge; the merge commit has the same tree. Parity test green after the host refresh.

## What changed
1. The landing gate judges one exact call as a commit stop: a Docker worker that holds the merge turn runs `git -C <its worktree> merge <full handed commit id>` (only `--no-ff` and `--no-edit` allowed), on its own task branch. It needs the commit record for the branch's current commit. Every other merge keeps the merge stop, and a commit record is never accepted for a merge stop. Rule: `apps/maestro/src/core/merge-turn-gate.ts`.
2. One order in every text: commit approval, merge of the handed commit, `tested`, merge approval. A Docker worker's branch is never rebased, by the host either: `merge-plan` prints no rebase step for it.
3. A conflict is resolved in the worktree and finished with `git commit` under the same commit record. `git merge --continue` stays a merge stop.
4. A container that shows an old epic state: the gate and `tested` refuse and say to relaunch with `--resume`.
5. `merge-turn` checks the task number before it gives the turn.
6. The approval guard no longer refuses `maestro-task-status.cjs` because of its own hint text (approved by the user inside this task).

## What the manager must do
- **Relaunch:** Docker workers launched before this merge keep the old gate. Stop each one and start it again with `--resume` before its merge turn. Tell the other epics' managers the same.
- **Host check, NOT YET PROVEN LIVE:** no real Docker worker has gone through this. With the next one, after `main` has moved in code since its launch: give the merge turn, and check that it lands with no step by the user other than the approvals. Only then remove the "Not yet proven live" line in `.claude/skills/task-queue/sub-concepts/landing.md`.

## Findings and caveats
- An adversarial review by someone who did not write the change came before the tests. It found no route to the merge stop or the default branch. Its findings were fixed or written down as limits; the reviewer did not recheck the fixes.
- Accepted limits (guard-design): a forged epic state can at most let a worker merge a commit into its own task branch; custom merge drivers and `pre-merge-commit` hooks still take part in that merge.
- `landing-192.test.ts` (lock wait) failed once when many files ran together, passed alone and in the full suite: a timing problem. Uncommitted edits to that test are in the main checkout and are not part of 297.
- The merge was a plain `git merge --no-ff` with `mark-merged` after it, approved by the user, so the suite ran before the merge and not after it.
