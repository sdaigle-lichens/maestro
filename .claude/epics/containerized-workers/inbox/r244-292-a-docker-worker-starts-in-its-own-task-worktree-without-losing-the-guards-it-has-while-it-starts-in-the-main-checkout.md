# Report r244: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md

- Task: 292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md
- Written: 2026-12-16T21:09:53.679Z
- From session: containerized-workers-292

# Report: task 292 (a Docker worker starts in its own task worktree)

**Outcome:** done. Commit 07d77b78 on task-292 (base 5861f6ca). Full verification left to the landing (the `tested` run in the merge turn).

**Run on it (before commit, same tree):** affected tests 1865 passed, 4 skipped, 3 failed. The 3 failures are landing-212 merge-plan tests ("Author identity unknown": host git has no user.name); they fail identically on the base 5861f6ca. Parity 44/44 after the user's two host `refresh:runtime` runs; `just typecheck`, `just lint`, `just check` ok. Reviewer round 2: success (round 1 failed on 3 findings, fixed). Manager review on-track (m067).

**Followed:** concept skills workers-and-landing, guard-design, maestro-architecture, plugin-libs-parity, updating-maestro, installing-maestro; design stop outcome from q047/q048: option A (per-launch read-only managed settings), R1 resume (launch_dir), D4 ignored mode, D5 probe first.

**What changed:** the agent container starts with the task worktree as cwd and CLAUDE_PROJECT_DIR (main as additional directory). Hooks and deny rules come from a per-launch managed settings file mounted read-only, with the launch's MAESTRO_*/GIT_*/CLAUDE_GUARDRAILS env pinned in it. Filtered settings.local.json overlays are mounted read-only; a symlink in the overlay path, a tracked overlay target or any git error other than "untracked" refuses the launch. launch_dir in the launch record; a worker launched before this change resumes in the old repo-root layout. enable-task-routing writes to main; injected notes cover the three cases. Plugin 0.16.94, libs regenerated, mirrors refreshed by the user.

**Probe results (user, real worker image, throwaway HOME):** (1) managed-settings hooks DO keep firing when a project file sets `disableAllHooks` -> D2 trade-off accepted (a worker may change its own permission rules, status line and env and add its own hooks, nothing else). (2) In the container, a session in a linked worktree did NOT load main's settings.local.json, unlike the docs and 291's host probe; main's filtered mount is kept as defense in depth. Not probed: whether a project `env` can override a `docker -e` variable (the pins cover it either way).

**Host check steps (a real Docker worker launch):** `pwd` and `CLAUDE_PROJECT_DIR` are the worktree; claim/report/channel records land in main; each hook fires once; code-graph Stop stamps the worktree; `git -C <main>` stays clean; resume of a worker launched before the change; a real `git rebase` in the container and `git status` right after launch; managed hooks keep firing under `disableAllHooks` in the worker; the worktree's `settings.local.json` is loaded. The merge needs the user's recorded answer: the commit changes host-run files (`.claude/scripts/**`, `.claude/maestro.json`, skills).

**Suggested follow-ups:** (a) three guards and the session-cleanup twin fire twice (`maestro-approval-guard.js`, `maestro-channel-write-guard.js`, `maestro-secret-guard.js`, session-cleanup): they never call `projectOwnsHook`/`containerRunsProjectHooks`, so the plugin copy in the image fires beside the registered read-only copy. (b) landing-212's 3 environment failures (no git identity on the host; fail on base 5861f6ca too). (c) test files are outside tsc scope. (d) a task with no number cannot launch in Docker (covered by run-args unit tests only). (e) the installed maestro plugin (0.16.93) is older than the runtime (0.16.94).

**Post-mortem items:** p036 (host command printed with a container-only path), p037 (reviewer/scribe channel writes refused in the worktree; orchestrator wrote them).
