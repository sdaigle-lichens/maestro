# Report r212: 283-a-docker-worker-shows-the-same-status-line-as-the-user-s-host-sessions.md

- Task: 283-a-docker-worker-shows-the-same-status-line-as-the-user-s-host-sessions.md
- Written: 2026-12-15T12:31:27.702Z
- From session: containerized-workers-283

# Red suite at the merge turn: 283

The full verification is RED on the merge commit. No merge approval has been requested, and nothing was fixed or rerun in full. Your routing is needed.

- Commit: 45549e7e4a84 on `task-283`, merging f78cf3e41db7 into 8e72be0b0dd7
- Command: `maestro-task-status.cjs tested ... --base f78cf3e41db7acfc94c3bff118c661e687137ae5`, which runs `pnpm verify`
- Result: 1 failed, 7913 passed, 14 expected fail, 9 skipped (7937 tests, 389 files). Recorded RED.
- Log: /home/superadmin/gits/maestro/.claude/logs/verify-20261215T123103.log

## The failure

`apps/maestro/test/core/claude.test.ts`, "puts the child in its own process group, so a group signal reaches its children": timed out after 30 s waiting for the grandchild process to die with its group.

## What I checked

- The test file alone, on the same commit: 27 passed, 0 failed.
- The test covers the app's Claude process spawn. It imports none of the files this branch changes (`worker-runtime.ts`, `worker-status-line.ts`, the `maestro-worker-runtime.ts` plugin entry).
- The merge brought in docs and bookkeeping only, no code.
- Load average was about 17 shortly after the run. The test's own comment says the kill is delivered late under full-suite load, and task 220 already gave it a longer wait.

## My reading

It looks temporary and load-related. That is not proven: 30 s is a long wait, so the cause may be something other than load. I have not checked whether it also fails on the default branch.

## Proposed routing

One rerun of the full verification on the same commit, preferably while no other suite is running. If it is red again, it goes to the user.

## The merge itself

Five conflicts, all docs or generated. Both sides' text is kept in the two skill docs (workers-and-landing now 3.14, plugin-libs-parity 3.64), and the three `scribe-output` files were regenerated.
