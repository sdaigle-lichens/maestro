# Report r008: 286-a-docker-worker-s-image-carries-the-project-s-dockerfile-fragment-set-in-worker-image-dockerfile.md

- Task: 286-a-docker-worker-s-image-carries-the-project-s-dockerfile-fragment-set-in-worker-image-dockerfile.md
- Written: 2026-12-14T16:52:18.558Z
- From session: worker-services-286

# 286: worker_image.dockerfile fragment — done, ready to merge

Commit: cc5aa813d7086c090f96704b00a68ae9e65c1092 on task-286, rebased onto main 7b72028a (285 landed). Plugin 0.16.77.

## What was run on it

- `tested --base 7b72028a`: `pnpm verify` exited 0 — full verification green on it (log `.claude/logs/verify-20261214T165203.log`).
- Before the commit: `just typecheck` green; 15 worker-image, worker-runtime and 285 secrets test files, 390 tests passed; parity 44/44 after the user's `pnpm refresh:runtime`.
- 285's managed-settings tag: the no-fragment check is property-based (same tag and Dockerfile with the key absent), and 285's pinned suites pass on the rebased tree.

## Rebase resolutions

index.ts / ipc.ts kept both import sets (ipc.ts drops the now-unused `parseWorkerImage`); guard-design: 310's row 8 kept, 286's COPY-flag row is 9, version 2.4; container.md and maestro-config-model carry both 285's and 286's text; libs and mirrors rebuilt, never hand-merged; guard-design AST re-extracted. Details in the task's review file.

## Findings

- The fragment checker needed 7 fix rounds (continuation joining, whitespace, heredoc detection, COPY flag quoting, repeated and case-variant --from). Final rule: COPY flags plain only, exactly one lowercase non-empty --from (user's choice, option 1).
- The reviewer flagged two wrong buildkit claims from @backend; they were kept out of the docs.
- Post-mortem: p005 (checker fix rounds), p006 (channel writes denied in the worktree), p007 (refresh:runtime churn).

## Owed (not done in this task)

- Live checks: terraform `-version` in a Docker worker built with a fragment, and `just infra-plan dev` once the acces-portail-email fragment and the credentials task are in place.
- Hand-offs: the acces-portail-email and bxl-racinette fragments; bxl-racinette's hard-coded /racinette paths.

## Note

Main has moved past 7b72028a (ccdb48d9, 5fd6c656: bookkeeping and docs); merge-plan decides whether that needs taking in.
