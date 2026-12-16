# Report r248: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md

- Task: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md
- Written: 2026-12-16T21:59:05.228Z
- From session: containerized-workers-292

Task 292 is merged (5b47403373bb). The user will take care of the follow-ups in the manager session; nothing is left for this worker. Open items, as listed in the done report r244:
- Three guards (maestro-approval-guard.js, maestro-channel-write-guard.js, maestro-secret-guard.js) and the session-cleanup twin fire twice in a Docker worker: they never call projectOwnsHook/containerRunsProjectHooks, so the plugin copy in the image fires beside the registered read-only copy.
- The 16 container-only test failures (ticketed as 318, incl. landing-212's 3 identity failures).
- The installed maestro plugin (0.16.93) is older than the project runtime (0.16.94).
- Host-only checks of a real Docker worker launch: pwd and CLAUDE_PROJECT_DIR are the worktree; records land in main; each hook fires once; resume of a worker launched before 292; a real rebase in the container and `git status` right after launch; managed hooks keep firing under disableAllHooks; the worktree's settings.local.json is loaded.
- Smaller: test files are outside tsc scope; a task with no number cannot launch in Docker (unit-tested only); post-mortem items p036, p037.
- The worktree and branch task-292 are kept until `finish-worker containerized-workers containerized-workers-292` runs.
