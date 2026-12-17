# Report r296: 329-a-docker-worker-launched-today-gets-a-ready-worktree-and-passes-guard-once-321-in-its-container-as-workers-launched-before-324-merged-did.md

- Task: 329-a-docker-worker-launched-today-gets-a-ready-worktree-and-passes-guard-once-321-in-its-container-as-workers-launched-before-324-merged-did.md
- Written: 2026-12-17T17:03:17.970Z
- From session: containerized-workers-329

Task 329 done. Commit 53ba52e80b03ba692e23a938597e3bea0f6ca72e on task-329 (on base 59cf8906).

Run on it (as the uncommitted tree, identical content): pnpm --filter maestro typecheck exit 0; vitest parity.test.ts, guard-once-321 (11/11 in this container with MAESTRO_APPROVALS_DIR set), worker-prepare-329, worker-worktree-329, worker-launch-refusal-329, worker-worktree-310, worktree-footprint, worker-runtime-cli, worker-launcher-lib-216: 9 files, 174 passed, 0 failed. Full verification left to the landing (the merge turn's tested run).

Causes:
1. False "is a symlink" NOT ready / no commit grant: the fd-pinned file confirmation read /proc/self/fd/<fd>; Docker Desktop's macOS virtiofs names a freshly created file by its backing path (/run/host_virtiofs/...), so every new file prepare wrote was refused. Introduced by dd1a0cd5 (task 310); the 324 timing is coincidental. Fix: confirmEntryFd checks dev+ino via lstat through the re-checked pinned directory (swap/replace/hard-link refusals kept).
2. Launcher started the worker anyway: it checked only prepare's exit code (0 on NOT ready). Never checked; no introducing commit. Fix: runPrepare stops before install/container on a NOT ready line, saying why.
3. guard-once-321 failing in containers: the container's MAESTRO_APPROVALS_DIR (approvals mount, 8a8d6b7e / task 177) leaked into the guards the tests spawn; test/helpers/env.ts pinnedEnv (from 321, b3b0c453) did not strip it. Fix: pinnedEnv deletes it unless passed explicitly.

Libs rebuilt, plugin 0.16.103, mirrors refreshed by the user, parity green. Docs: guard-design, workers-and-landing, task-queue/epics, test-maestro hook-script-tests.

Findings / not covered: the virtiofs naming cannot be reproduced in tests — criterion 1 is proven only by a fresh worker launch after landing; guard-once-321 not re-run on the host after the fix (variable normally unset there). worker-worktree still exits 0 on NOT ready and labels every link refusal "is a symlink" (wording only).

Version rule for the merge turn: every change under plugins/maestro bumps plugin.json patch; if main moved past 0.16.102 (326/328), re-bump on top and rebuild libs + parity.
Host-run files on the branch (.claude/maestro.json, .claude/scripts/**, .claude/skills/**): the merge needs the user's recorded answer.
Post-mortem: clean session, nothing recorded.
