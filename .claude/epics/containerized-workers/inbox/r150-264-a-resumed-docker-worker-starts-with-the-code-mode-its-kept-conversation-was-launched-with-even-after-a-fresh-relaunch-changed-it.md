# Report r150: 264-a-resumed-docker-worker-starts-with-the-code-mode-its-kept-conversation-was-launched-with-even-after-a-fresh-relaunch-changed-it.md

- Task: 264-a-resumed-docker-worker-starts-with-the-code-mode-its-kept-conversation-was-launched-with-even-after-a-fresh-relaunch-changed-it.md
- Written: 2026-12-08T00:04:07.892Z
- From session: containerized-workers-264

Approval request: commit stop for task 264.

Commit: the work is uncommitted on branch task-264 on top of 04d4fda8 (HEAD 04d4fda87539a4c9307e174a7ef136cd48b3e4dd). Proposed message: `fix(maestro): a resumed Docker worker uses the Code Mode its kept conversation was started with (264)`.

Changed (14 files): launcher `plugins/maestro/scripts/maestro-worker-runtime.cjs` and its generated lib, `apps/maestro/src/core/worker-runtime.ts` and its plugin-entries export, 24 tests in `worker-code-mode-cli-187.test.ts`, concept skills `task-queue` (epics sub-concept) and `maestro-architecture`, scribe-output ASTs, the `.claude/scripts` mirrors (refreshed on the host), plugin.json and `.claude/maestro.json` 0.16.38 to 0.16.39.

Verified: manager review m043 on-track; @test, @reviewer (no defects) and @scribe done. After the host ran `pnpm --dir <worktree> refresh:runtime`, parity.test.ts passes (44 of 44) and `just verify` is green (321 files, 6188 passed, 0 failed).

Not covered: no real docker run or real Claude refusal (docker stub only). A fresh launch saves its Code Mode file before `docker run`, so a failed fresh launch still updates it (documented).

Nothing in this commit touches agents, skills' workflow settings, rules or settings hooks beyond the refreshed mirrors; no push.
