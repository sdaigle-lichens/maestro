# Task 285 — manager review brief (round 1)

## Goal
Opt-in temporary credentials for a Docker worker: `worker_env_file` (passed with `--env-file`) and a read-only credentials folder, both re-read at every launch and resume, never image inputs.

## Deviations
- No new tests yet: the backend left them to the @test step (next on the path), with test hints in its channel file. Existing affected suites pass except parity.test.ts (2 failures), which only needs the host-side `.claude/scripts` mirror refresh (`! pnpm --dir /home/superadmin/gits/maestro-task-285 refresh:runtime`, EROFS in the sandbox).
- Regenerating libs also changed `scripts/lib/maestro-epic.cjs` and `maestro-rule-move.cjs`, which were stale against their sources on the base. That's not part of this ticket's logic.

## Decisions
- Key shape: `worker_credentials: { dir: string; env?: { NAME: "file" } }` beside `worker_env_file: string` (absolute or `~/`).
- Fixed container path `/run/maestro-credentials`, mounted read-only as a whole folder; also sets `MAESTRO_CREDENTIALS_DIR`; each mapped NAME points at `/run/maestro-credentials/<file>`.
- Only the agent's run container gets them, never the prepare/install containers.
- The managed-settings Read/Edit deny rules for that path are always present, so the image tag changes exactly once and never depends on the settings.
- Reserved names: ANTHROPIC_*, CLAUDE_*, HOME, PATH, NODE_PATH, plus every name the launcher's run, prepare and install argument builders set, widened to their prefix families (MAESTRO_*, GIT_*, npm_*). CI is matched exactly.
- The secret guard (Docker workers only) refuses file tools on the folder and shell commands naming the path or `MAESTRO_CREDENTIALS_DIR`.
- Plugin 0.16.74 → 0.16.75.

## Touches
worker-runtime.ts, plugin-entries/maestro-worker-runtime.ts, types.ts, config.ts (new `worker-secrets` mergeSlice arm), contracts.ts, core/index.ts, shared/ipc.ts, preload, main/ipc.ts (`data:worker-secrets`, `project:worker-secrets:set`), routes/maestro.tsx (new WorkerSecretsCard), plugin launcher maestro-worker-runtime.cjs, maestro-secret-guard.js, plugin.json, regenerated libs.

## Sibling impact
Same files as open tasks 279 and 283 (config model and page, run args) and the later worker-services tasks (Dockerfile fragment, services). Whichever task merges later rebases, re-runs refresh:runtime and takes the next patch version, as the ticket says.

## Questions
- Is it fine that the secret guard also refuses any shell command naming `MAESTRO_CREDENTIALS_DIR`? This includes `aws` invoked with `AWS_SHARED_CREDENTIALS_FILE=$MAESTRO_CREDENTIALS_DIR/...`, so workers should rely on the mapped variables instead.

## Commit request (after test, reviewer and scribe)

Status: @test added 53 tests in 5 new files, all passing. @reviewer: SUCCESS, with 465 of 465 tests passing across 12 affected files, plus typecheck, lint and prettier. 4 non-blocking warnings: the guard doesn't resolve `..` segments (the managed deny still covers it); the IPC save checks only sibling worktree names (the launcher re-checks); no symlink-into-repo test; the env file is read twice. @scribe: herdr.md "Secrets in a worker", plus the maestro-architecture, workers-and-landing and maestro-config-model skills. The task 283 "no credential is carried" passage isn't on this branch yet, so it's replaced when 283 is rebased. Parity 44/44 after the host refresh:runtime. Full verification left to the landing.

Files staged by path: every modified file in `git status` (src, plugin scripts and libs, `.claude/scripts` mirrors, skills, `scribe-output` ASTs, `.claude/maestro.json` runtimeVersion 0.16.74 from /maestro-update, plugin.json 0.16.75) plus the 5 new test files under apps/maestro/test/{core,renderer}/*-285.test.ts.

Proposed commit message:

    feat(maestro): opt-in temporary credentials for Docker workers (285)

    worker_env_file is passed with --env-file. worker_credentials { dir, env } mounts a
    read-only folder at /run/maestro-credentials. Both are re-read at every launch and
    resume. The launch refuses a bad path, a bad line or a reserved name, and never
    prints a value. The managed settings and the secret guard deny the folder.
    Also: /maestro page card, config slice and IPC, docs, tests. Plugin 0.16.75.

Earlier (round 1): no commit (uncommitted in worktree).

## Merge request

Committed (approved r001) as 989fa66aa9e3 on task-285, rebased onto main 8218f051 (main had not moved; plugin 0.16.75 is the next patch). `tested` ran `pnpm verify` on 989fa66a: exit 0. **Full verification green on it**, recorded, so the merge skips its own run when the code is identical. Done report: r002.

Merge plan (`merge-plan`: READY, BEHIND 0 main, merges=clean):
- Bookkeeping only (the merge commits it itself): epic worker-services state/inbox/post-mortem/EPIC.md, the 285 and 286 review files, status.json.
- STEP 1 merge (sandbox-blocked from the worker, so the user runs it on the host):
  `! CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge 285-a-docker-worker-gets-temporary-credentials-from-an-env-file-and-a-read-only-credentials-folder-outside-the-repo.md`
  It merges task-285 into main with --no-ff, removes the worktree, deletes the branch and records the landing.

## Rebase after 310 (new commit request)

Task 310 landed first (main e23cdddc, plugin 0.16.75), so task-285 conflicted and was rebased: 989fa66a became 7ee6dddb.
- Conflicts: only the `last-update` stamp of the maestro-architecture and workers-and-landing SKILL.md files. Both branches had bumped them to the same version, so 285 now takes 2.7 and 3.4, stamped at e23cdddc. All text from both sides is kept, and the two `scribe-output/*.ast.json` files were regenerated with code-graph extract.
- Plugin version: 310 took 0.16.75, so 285 bumps to 0.16.76 (uncommitted, the only pending change). The rebuilt libs match the committed ones, and parity passes, so no refresh:runtime was needed.
- Run on the rebased tree: parity plus the 6 affected suites, 156/156 green; typecheck green. Full verification left to the landing (`tested` reruns it on the new commit before the merge approval).

Proposed commit message:

    chore(maestro): bump plugin to 0.16.76 for 285 after rebase onto 310

Then a new merge approval is needed for the resulting commit.

## Merge request (after the rebase)

Committed (approved r004) as 20d88031dbe6 on task-285, which contains main e23cdddc. `tested` ran `pnpm verify` on 20d88031: exit 0 (log .claude/logs/verify-20261214T162015.log). **Full verification green on it**, recorded.

Merge plan: READY, BEHIND 0 main, merges=clean. Bookkeeping only besides the branch: the host-workers and worker-services epic state and inbox, post-mortem.json, the 285 and 286 review files, status.json. STEP 1 merge (sandbox-blocked, the user runs it on the host):
  `! CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge 285-a-docker-worker-gets-temporary-credentials-from-an-env-file-and-a-read-only-credentials-folder-outside-the-repo.md` Run: just typecheck green; affected suites 310/312 (parity stale mirrors only). Full verification left to the landing.
