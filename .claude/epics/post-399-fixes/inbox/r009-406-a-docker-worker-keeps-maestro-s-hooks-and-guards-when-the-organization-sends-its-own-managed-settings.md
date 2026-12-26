# Report r009: 406-a-docker-worker-keeps-maestro-s-hooks-and-guards-when-the-organization-sends-its-own-managed-settings.md

- Task: 406-a-docker-worker-keeps-maestro-s-hooks-and-guards-when-the-organization-sends-its-own-managed-settings.md
- Written: 2026-12-25T23:39:06.376Z
- From session: post-399-fixes-406

# 406: @backend is blocked, one probe must run outside the sandbox

**Not a done report.** No application code has changed and nothing is committed (branch tip 4c1ce96a). No type check or test was run, because there is no code change yet. Full verification left to the landing.

**Blocked agent:** @backend, at the end of the ticket's first step (the probes).

**What it needs:** one command run on the host, outside the sandbox, with Docker running:

    node /tmp/claude-501/probe-406/run-in-docker.mjs

**Why:** the probe must write a managed settings file. This session's sandbox can reach neither Docker nor the macOS managed-settings folder. The result decides whether Maestro's hooks are registered in both the managed file and `--settings`, or in `--settings` only.

**What it touches:** it starts one temporary container, `maestro-probe-406`, from an existing worker image of this project and removes it at the end. No network, no pull, no token, no home folder, no repository. The only host file it writes is `/tmp/claude-501/probe-406/docker-out/docker-result.json`. I read the three scripts and they match this. The Docker options themselves have not been run yet.

**Results so far** (Claude Code 2.1.358 on macOS, logged out, mock API):

- `disableAllHooks: true` written during the session does not stop the `--settings` hooks when `--settings` says `disableAllHooks: false`. It does stop them when `--settings` says nothing, so the explicit `false` is required.
- `claudeMdExcludes` is honoured in `--settings`.
- For a Bash call, the PreToolUse hook finishes before the command starts. Code Mode's REPL was not tested.
- Not observed: the same command in the managed file and in `--settings`. That is this request.
- Not covered by either run: an interactive session, and a logged-in session with remote settings. Both stay in the rollout's host check.

Details: `.claude/maestro-tasks/notes/worker-hooks-settings-probe.md` in the task-406 worktree.

**Next:** once the result file exists, tell this session (post-399-fixes-406) and @backend is resumed.
