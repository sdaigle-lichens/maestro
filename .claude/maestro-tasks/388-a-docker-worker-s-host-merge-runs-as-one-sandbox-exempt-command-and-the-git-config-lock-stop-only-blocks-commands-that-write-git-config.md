# A Docker worker's host merge runs as one sandbox-exempt command and the .git/config.lock stop only blocks commands that write .git/config

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Post-mortem p078 and p081, and the on-hold .claude/epics/containerized-workers/draft-config-lock.md. On Linux, Claude Code's own sandbox protects .git/config and leaves an empty read-only .git/config.lock placeholder; 385's and 381's host merges were stopped by it (the files appeared 14 and 22 minutes before each merge, local time), and on 381's second attempt the manager watched its own sandboxed git stash push recreate it within seconds. Task 282 only detects the file and refuses merge, mark-merged, worktree and sync up front, whatever made it; task 288 and the on-hold draft found that a long-running sandboxed command (for example the manager's watch) keeps the placeholder while it runs. The user asked whether the earlier fixes never worked or the problem came back another way. Step one, a diagnosis in the done report: what creates and keeps the file (the merge's own sandboxed set-aside and restore, and other long-running sandboxed commands), and which of docker-merge's git steps actually write .git/config. Then, as the user chose: (a) the host merge's set-aside stash, docker-merge and restore become one sandbox-exempt command, so a manager runs the whole merge in one call with no sandboxed git in between, keeping today's refusals (a restore conflict keeps the named stash, a moved branch, the bookkeeping commit rules); the exempt stash push and pop run with hooks and fsmonitor off, as the merge does, with paths only from the plan; (b) the 282 up-front stop is narrowed to commands that write .git/config; (c) the draft's three items are folded in: a bounded wait before refusing, a refusal message that names a running sandboxed command first and the rm last, and the per-command check from (b); then the draft is closed as done by this task. Update merge-plan output, the land-the-task step 9 text, the manager's merge steps and guard-design's docker-merge exclusion row to match. Manager SKILL.md stays within .claude/rules/maestro-manager-size-caps.md. Code, tests, docs, plugin libs and mirrors, plugin.json patch bump.

## Acceptance criteria

- [ ] The done report holds the diagnosis: what creates and keeps .git/config.lock, and which docker-merge git steps write .git/config, with evidence
- [ ] merge-plan for a Docker worker's task with a differing file to set aside prints one merge command that sets aside, merges and restores; no sandboxed git step is printed in between
- [ ] A test shows the set-aside file is restored after a clean merge and kept in the named stash on a restore conflict, with today's messages
- [ ] The exempt stash steps run with hooks and fsmonitor off (a test)
- [ ] With the placeholder present, a command that does not write .git/config is no longer stopped, and one that does still is, after a bounded wait, with a message naming a running sandboxed command first and the rm last (tests)
- [ ] The manager skill, land-the-task and guard-design describe the one-call merge; draft-config-lock.md is closed as done by this task
- [ ] The done report gives a host live check, with the precondition that the user ran /maestro-update on the new version so the sandbox exclusion names it: a manager in the Linux sandbox merges a Docker worker's task in one call
- [ ] plugin.json patch bumped; full verification at the landing

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs (guarded; docker-merge, merge-plan, configLockProblem) or its source
- apps/maestro/src/core/landing-plan.ts, landing-guards.ts, protected-plugin.ts (exclusion lines) as needed
- plugins/maestro/skills/land-the-task/SKILL.md (step 9)
- plugins/maestro/skills/maestro-manager/SKILL.md (size caps) and references/containerized-worker.md
- .claude/skills/guard-design/SKILL.md (docker-merge exclusion row; may be the user's hand)
- .claude/epics/containerized-workers/draft-config-lock.md
- tests
- plugin libs and .claude/scripts mirrors (generated)
- plugins/maestro/.claude-plugin/plugin.json (version)

## Blocked by

- `387-the-host-s-writes-into-an-epic-s-worker-writable-folders-refuse-symbolic-links-instead-of-following-them.md`
