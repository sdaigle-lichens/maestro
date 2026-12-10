# Report r186: 282-removing-a-finished-task-s-checkout-frees-its-disk-space.md

- Task: 282-removing-a-finished-task-s-checkout-frees-its-disk-space.md
- Written: 2026-12-10T21:27:40.509Z
- From session: containerized-workers-282

# Done: 282 removing a finished task's checkout frees its disk space

Outcome: done. Commit 0ef45cc03686e3820a0b735080168abc9baf4026 on task-282, based on f6ea3f02. Verified: host refresh:runtime ran, parity.test.ts green, and `just verify` (lint, check, typecheck, full suite) passed in the worktree on the same tree that was then committed. Plugin 0.16.50.

## What changed
1. Landing cleanup (merge, mark-merged): `git status --porcelain` must be empty, then `git clean -ffdXq` deletes ignored files, then `git worktree remove`. A dirty worktree is untouched with the existing note; the main checkout is never cleaned.
2. After a successful image rebuild the existing prune runs (superseded images and stopped containers only), under the prune lock after the build lock is released. It never prunes the build cache; the output names `prune --build-cache`. A prune failure keeps the build exit code.
3. Worker-modules finding (root cause for the reported run NOT confirmed; its folders could not be inspected): the launcher records a worker only when the task resolves to an epic, so for a task outside every epic `finish-worker` can never name the worker; the folder was still created, and merge/mark-merged removed the worktree without reaching it. Also `remove-worker` dropped the record but left the folder, after which finish-worker could not find it. Fix: the launcher writes a .maestro-task mark in the folder; landing calls removeLandedTaskModules (skips workers still recorded, finish-worker keeps those); removeWorker removes the folder; both go through the existing removeWorkerModules, no second deletion. Folders created before this change have no mark and are not found.
4. .git/config.lock: sync, worktree, merge and mark-merged stop with exit 1 before any git step for a regular, empty, read-only file; they name it, say it is most likely a sandbox placeholder and print `! rm -f '<path>'`; never deleted. Non-empty, writable, /dev/null symlink or absent: not reported. Evidence on the creator: none found by this task. Manager's evidence: it reappeared a third time on the host at 15:30:56 local (regular, empty, -r--r--r--, owner superadmin) minutes after the worker launch and the user's worktree remove + branch -d + prune, and was cleared shortly after.

## Findings and caveats
- The prune-failure test covers only an image rm failure in the docker stub.
- The launcher's mark write is covered by a real-launcher test (worker-registration-281.test.ts).
- code-graph extract refused for task-queue and maestro-architecture (graph built by 0.3.67, running plugin 0.3.65); apply ran on the existing ASTs. Re-run extract after updating the code-graph plugin.
- Installed maestro plugin (0.16.47) is older than this runtime (0.16.50).
- Sibling: 212 also edits maestro-task-status.cjs; whoever merges second rebases, runs refresh:runtime and takes the next patch version.
- Process notes: @backend and @test each ended HANDOFF: success without the route payload (the test payload went to the wrong receiver, scribe); the orchestrator wrote the channel files from their final messages. No post-mortem written (no heavy steering).

## Merge
Merge request follows after the approval. Docs updated: task-queue (task-claims.md, SKILL.md), maestro-architecture, plugin-libs-parity.
