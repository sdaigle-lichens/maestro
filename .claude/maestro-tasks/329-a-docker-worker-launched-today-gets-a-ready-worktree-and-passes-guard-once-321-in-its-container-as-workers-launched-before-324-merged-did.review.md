# Manager review brief — task 329 (round 1)

## Goal
Docker workers launched from current main get a ready worktree (no false "is a symlink", commit grant written); the launcher refuses to start a worker whose prepare reported NOT ready; guard-once-321 passes in a container and on the host.

## Deviations
- The launch refusal is in the plugin's Docker launcher (plugins/maestro/scripts/maestro-worker-runtime.cjs + helpers in src/core/worker-runtime.ts), not in worker-launcher.ts / epics.ts as the ticket guessed: the plugin script is the Docker launch path.
- The two problems have **separate causes** (the ticket assumed one might be shared).
- The link between the regression and 324 is coincidental: the prepare cause predates 324.

## Decisions
- Problem 1 cause: dd1a0cd5 (task 310) verifies an opened file through /proc/self/fd/<fd> readlink; Docker Desktop's macOS virtiofs reports a freshly created file under its backing path (/run/host_virtiofs/...), so every new file prepare creates is refused as a link. Fix: re-check the pinned directory by path, then compare dev+ino of the open fd with an lstat of the entry through that directory (swap/replace/hardlink still refused; 310 swap tests pass).
- Problem 2 cause: the launcher checked only prepare's exit code (0 on NOT ready) and file presence. Fix: parse the `is NOT ready: <why>` line and stop before install/container with "...so the worker was not started (no install, no container): <why>".
- Problem 3 cause: the container's MAESTRO_APPROVALS_DIR (read-only approvals mount, added by 8a8d6b7e / task 177) leaks into the guards the test spawns; test/helpers/env.ts (from 321, b3b0c453) did not strip it. Fix: the helper deletes it unless a test passes it explicitly. 7/11 → 11/11 in this container.
- Left as is: worker-worktree still exits 0 on NOT ready; its message wording unchanged.

## Touches
apps/maestro/src/core/worktree-footprint.ts, worker-runtime.ts, plugin-entries/maestro-worker-runtime.ts; apps/maestro/test/helpers/env.ts; plugins/maestro/scripts/maestro-worker-runtime.cjs; rebuilt lib/maestro-session.cjs and lib/maestro-worker-runtime.cjs; plugin.json 0.16.102 → 0.16.103. New tests (plain file in fresh worktree, launcher refusal, helpers) come next from @test.

## Sibling impact
326 and 328 also bump plugin.json and rebuild libs: whichever merges later re-bumps and rebuilds (as the ticket says). The env-helper change affects every test using pinnedEnv but only removes an inherited variable that is unset on the host.

## Questions
None.


---

## Commit request (stop: commit, on top of 59cf8906a023d2d01f0a80038dfc21c4dc59e01f)

### Changed
- .claude/maestro.json
- .claude/scripts/lib/maestro-session.cjs
- .claude/scripts/lib/maestro-worker-runtime.cjs
- .claude/scripts/maestro-worker-runtime.cjs
- .claude/skills/guard-design/SKILL.md
- .claude/skills/task-queue/sub-concepts/epics.md
- .claude/skills/workers-and-landing/SKILL.md
- apps/maestro/.claude/skills/test-maestro/references/hook-script-tests.md
- apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts
- apps/maestro/src/core/worker-runtime.ts
- apps/maestro/src/core/worktree-footprint.ts
- apps/maestro/test/helpers/env.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/scripts/lib/maestro-session.cjs
- plugins/maestro/scripts/lib/maestro-worker-runtime.cjs
- plugins/maestro/scripts/maestro-worker-runtime.cjs
- scribe-output/guard-design.ast.json
- scribe-output/workers-and-landing.ast.json
- apps/maestro/test/core/worker-launch-refusal-329.test.ts
- apps/maestro/test/core/worker-prepare-329.test.ts
- apps/maestro/test/core/worker-worktree-329.test.ts

Host-run files touched (the merge needs the user's answer): .claude/maestro.json (runtimeVersion 0.16.103, from refresh:runtime), .claude/scripts/** mirrors, .claude/skills/**.

### Did
- @backend: three fixes (prepare dev+ino check, launcher NOT-ready stop, test env strips MAESTRO_APPROVALS_DIR); libs rebuilt; plugin 0.16.103.
- @test: 3 new test files (20 tests); guard-once-321 11/11 in this container.
- @reviewer: SUCCESS; swap/replace/hard-link refusals hold, fails closed.
- @scribe: guard-design, workers-and-landing, task-queue/epics, test-maestro hook-script-tests updated.
- User ran pnpm refresh:runtime for this worktree.

### Deviations from the ticket
Launch refusal lives in the plugin's Docker launcher (maestro-worker-runtime.cjs), not worker-launcher.ts/epics.ts. Problems 1 and 3 have separate causes. Not reproducible in tests: Docker Desktop virtiofs naming (proved only by a fresh launch after landing).

### Verified
On the uncommitted work over 59cf8906a023d2d01f0a80038dfc21c4dc59e01f: typecheck exit 0; vitest parity + guard-once-321 + 3 new + 4 related worker/worktree files: 9 files, 174 passed (parity green after the refresh). Full verification left to the landing (the merge turn's `tested` run).

### Proposed commit message
```
fix(maestro): docker worker prepare no longer reports plain files as links; launcher stops on NOT ready (329)

- worktree-footprint: confirm an fd-pinned file by dev+ino through the re-checked pinned
  directory instead of the /proc/self/fd readlink (Docker Desktop virtiofs names new files
  by their backing path; introduced by dd1a0cd5)
- maestro-worker-runtime: stop before install/container when prepare prints NOT ready
- test env helper: strip inherited MAESTRO_APPROVALS_DIR (8a8d6b7e) so guard-once-321
  passes in containers
- new tests worker-prepare-329, worker-worktree-329, worker-launch-refusal-329
- libs rebuilt, mirrors refreshed, plugin 0.16.103, concept skills updated

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```


---

## Merge request (stop: merge, commit d8676da060711f650191df57ab807c18113ad580)

### Merge plan
Merge task-329 (tip d8676da0 = 53ba52e8 + merge of handed base 13d69f04, clean, no conflicts) into the default branch on the host with `--no-ff` via `maestro-task-status.cjs merge` (Docker worker: git only on the host, no project command), then remove the worktree and the branch.

### Verified
`tested --base 13d69f04`: `pnpm verify` exited 0 on d8676da0 — full verification green on it (log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261217T171133.log).

### Needs the user's answer
The branch changes host-run files: .claude/maestro.json (runtimeVersion 0.16.103), .claude/scripts/lib/maestro-session.cjs, .claude/scripts/lib/maestro-worker-runtime.cjs, .claude/scripts/maestro-worker-runtime.cjs, .claude/skills/{guard-design,workers-and-landing,task-queue/sub-concepts/epics.md}, apps/maestro/.claude/skills/test-maestro/references/hook-script-tests.md.
