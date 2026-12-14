# Report r002: 285-a-docker-worker-gets-temporary-credentials-from-an-env-file-and-a-read-only-credentials-folder-outside-the-repo.md

- Task: 285-a-docker-worker-gets-temporary-credentials-from-an-env-file-and-a-read-only-credentials-folder-outside-the-repo.md
- Written: 2026-12-14T15:29:59.706Z
- From session: worker-services-285

# Task 285 — done report

**Outcome:** Implemented opt-in temporary credentials for Docker workers.
- `worker_env_file`: passed with `docker run --env-file`.
- `worker_credentials: { dir, env? }`: the folder is mounted read-only as a whole directory at `/run/maestro-credentials`. `MAESTRO_CREDENTIALS_DIR` is set, and each mapped NAME points at `/run/maestro-credentials/<file>`.
- Both are re-read at every launch and resume, and only the agent's run container gets them. Neither is an image input.
- Refusals name the setting, give a line number for a bad line, never print a value, and stop the launch.
- Reserved names come from the launcher's run, prepare and install argument builders.
- The managed settings always carry the Read/Edit deny for the folder, so the tag changes once. The secret guard refuses tools and commands that name the folder or `MAESTRO_CREDENTIALS_DIR`.
- The /maestro page has a WorkerSecretsCard (config slice `worker-secrets`, IPC `data:worker-secrets` and `project:worker-secrets:set`).
- Plugin 0.16.75.

**Commit:** 989fa66aa9e3f0f63240b85adc170f7e2bba4e26 on task-285, rebased onto main 8218f051 (main had not moved).

**Run on it:** `tested` ran `pnpm verify` (lint, check, typecheck, test), exit 0. Log: `.claude/logs/verify-20261214T152945.log`. **Full verification green on it.** Parity 44/44 after the host `pnpm --dir /home/superadmin/gits/maestro-task-285 refresh:runtime`.

**Findings (reviewer, non-blocking, accepted):**
1. The secret guard's file-tool check does not resolve `..` segments. The managed-settings deny still covers the path.
2. The IPC save checks only `<repo>-task-N` sibling names, not registered worktrees. The launcher re-checks with `git worktree list`.
3. No test for a symlink resolving into the repository (the code uses realpathSync).
4. The env file is read at check time and again by docker (a race on a user-controlled host file).

**Deviations:**
- Task 283's "no credential is carried" passage is not on this branch (283 not merged), so nothing was replaced. Whichever of 283 and 285 merges second must replace it with the opt-in rule (documented in herdr.md "Secrets in a worker").
- The /maestro page tests pin the source and wiring (no jsdom or Testing Library installed). There is no rendered click/save test.
- Regenerating the libs also refreshed `maestro-epic.cjs` and `maestro-rule-move.cjs` (the manager accepted this; task 287 also touches maestro-epic.cjs, settled with refresh:runtime at merge).

**Live checks owed to the user:**
- `aws sts get-caller-identity` from a Docker worker through `worker_env_file`, and again through `worker_credentials` (`AWS_SHARED_CREDENTIALS_FILE` -> `credentials`).
- A host refresh of the folder (write, then rename) reaching a running worker.

**Hand-off (out of scope):** project-side setup in acces-portail-email and bxl-racinette.

**Post-mortem items recorded:** p002 (injected skill `fast-test-suite` does not exist), p003 (backend skipped tests, and the test step needed a second round for the page criterion), p004 (leftover `.git/config.lock` sandbox placeholder blocked the worktree step).

**Suggested ticket changes:** follow-ups for reviewer warnings 1 and 2 (normalize paths in the guard, pass registered worktrees to the IPC check). Add a jsdom/Testing Library setup if rendered page tests are wanted.
