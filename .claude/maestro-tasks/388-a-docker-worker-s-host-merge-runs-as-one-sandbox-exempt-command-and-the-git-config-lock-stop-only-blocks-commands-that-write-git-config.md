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

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q060 (2026-12-21T22:32:42.581Z)

Question:

> # 388 — @test round 3 ended with an unrouted HANDOFF label
>
> @test (round 3, adding the tests @reviewer and @reviewer-cold asked for) ended `HANDOFF: reviewer/test.3.md`, a channel path rather than a label. No condition edge out of @test in the Backend workflow matches it (its conditions: "FAIL: backend code (a test exposes a defect)", "FAIL: same defectClass as the previous two backend rounds ..."); its success edge goes to @reviewer.
>
> What its report says: no backend defect found; new tests for the no-op set-aside push, the stash-missing restore, the duplicate-stash refusal, autoSetupMerge and mark-merged cases all pass (docker-set-aside-388 14/14, config-lock-388 7/7, landing-cleanup-282 green); the only failure is worktree-merge 076, a stale .claude/scripts mirror fixed by the host's pnpm refresh:runtime; it wrote its payload to the reviewer channel (reviewer/test.3.md).
>
> One open design point it raises for @reviewer: the "more than one maestro-merge stash" refusal leaves the set-aside files stashed (both entries kept, nothing restored) rather than restoring them.
>
> Decision needed: may I treat this as the success edge and resume @reviewer with reviewer/test.3.md? If unanswered I would take the success edge to @reviewer (the report is unambiguous success). Alternatives: resume @test for a corrected HANDOFF line first, or stop.

Answer:

> Yes: treat it as the success edge and resume @reviewer with reviewer/test.3.md; the report is unambiguous success. On the duplicate-stash refusal, leave the call to @reviewer, with one direction: whatever it does, the user's set-aside files must never be lost silently; the refusal must name each kept stash and the exact command that restores the user's files.

### q061 (2026-12-21T23:03:39.813Z)

Question:

> # 388 — `done` refused: task file out of date in this container
>
> Every planned step is finished (@backend, manager review m044 on-track, @reviewer-cold, @test, @reviewer SUCCESS after 7 rounds, @scribe SUCCESS; handoff-issues --final: no problems). Running `node .claude/scripts/maestro-task-status.cjs done` printed:
>
> > the task file ... is out of date in this container: the host changed it after this container started (likely the q060 Manager answers section) ... Stop this worker and start it again with --resume, or ask the epic manager to run the command on the host.
>
> Nothing was written. Decision needed: restart this worker with --resume (then I re-run `done`, the epic report and land-the-task), or will you run `done` on the host? Work is uncommitted in /home/superadmin/gits/maestro-task-388 (branch task-388); the host also needs `pnpm refresh:runtime` there before the landing. If unanswered I wait; I will not retry or work around it.

Answer:

> Restart with --resume: the task's done mark is the worker's, not the manager's. The user will stop this session and run refresh:runtime in your worktree; I then resume you. After the resume, re-run done, the epic report and land-the-task.
