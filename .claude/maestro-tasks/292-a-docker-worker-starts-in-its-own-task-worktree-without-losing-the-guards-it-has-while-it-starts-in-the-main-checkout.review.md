Round 1 — manager review (direction brief, no code)

## Goal
A Docker worker's claude starts in its task worktree (`-w <worktree>`, `CLAUDE_PROJECT_DIR=<worktree>`) and keeps every guard it had when it started in the main checkout.

## Deviations
- Fact 2 of the host probe differs from the docs and 291: in the container a session in a linked worktree did NOT load main's `settings.local.json`. Main's filtered mount is kept anyway (defense in depth).
- The managed settings file is a single-file read-only bind (written once by the launcher in its temp dir, never renamed), an exception to the "whole folders" mount convention.
- The "Ignored-mode Docker launch (222)" bullet lives in `workers-and-landing/SKILL.md`, not `container.md`; updated there.
- A task with no number cannot launch in Docker at all (it needs a worktree registration), so that layout has run-args unit tests only.

## Decisions (as approved by manager and user)
- D1 Option A: Maestro's hooks move from `--settings` to a per-launch managed settings file (the image's baked deny rules plus hooks by absolute path under main's read-only `.claude/scripts`, `MAESTRO_WORKER_HOOKS=project` kept), mounted read-only over `/etc/claude-code/managed-settings.json`. Nothing is mounted over the worktree's tracked `settings.json` or `.claude/scripts`.
- The filtered `settings.local.json` (no hooks, no read block) is mounted read-only over the worktree's git-ignored one; a tracked `settings.json` with the read block REFUSES the launch with an actionable message.
- D2 trade-off accepted only because managed hooks survive `disableAllHooks` (probe): a worker may change its own permission rules, status line, env and add hooks, nothing else. Recorded in the docs.
- D3 R1: the launch record gains `launch_dir`; an old record or none resumes in the old layout (`-w <repo root>`).
- D4: ignored-mode installs mount the lifted `settings.json` copy read-only over the worktree's untracked file; unit test covers the mount.
- `maestro-enable-task-routing.js` writes to the main checkout and is skipped in a Docker worker. Injected notes: started-in-worktree says no `--root`; moved-into-worktree keeps `--root`; the Docker note names the main root.

## Touches
`apps/maestro/src/core/worker-runtime.ts`, `merge-trust.ts` (launch record), `plugin-entries/maestro-worker-runtime.ts`; plugin `maestro-worker-runtime.cjs`, `maestro-enable-task-routing.js`, `maestro-inject-agent-context.js`, generated libs, `plugin.json` 0.16.93 → 0.16.94; tests (new `launch-record-292.test.ts`, updated worker-runtime, cli, resume-188, herdr-relay-217, status-line-283, hook-delivery-290, host-worker-main-channels-294, worktree-channel-delivery); docs: workers-and-landing, container.md, maestro-architecture, notes/256.

## Sibling impact
283's status-line check now reads the worktree's project settings (test updated). 294's channel mechanism is reused unchanged and tested for a Docker worker. Hooks that fire twice (three guards + session-cleanup) are unchanged and out of scope: suggested follow-up in the done report.

## Questions
Open, not passed:
- parity.test.ts is red until the host runs `! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-292 refresh:runtime` (handed to the user by the manager); must be green before `tested`.
- 3 failures in `landing-212.test.ts` ("Author identity unknown"): @test will run them on the base commit in this container to decide whether 292 caused them.
- No real container run yet: git status clean after launch, rebase in the container, managed hooks firing under `disableAllHooks` in the worker, worktree `settings.local.json` loaded are host checks for the done report.

## Commit stop: proposed commit

Base: 5861f6ca. Full verification left to the landing (the `tested` run in the merge turn). Run on the working tree before the commit: affected tests 1865 passed, 4 skipped, 3 failed (landing-212, "Author identity unknown", identical on base 5861f6ca, environment), parity.test.ts 44/44 after the user's second host `refresh:runtime`, `just typecheck`, `just lint`, `just check` ok. Reviewer round 2: success.

Mirrors under `.claude/scripts/**` and `.claude/maestro.json` come from the user's host `refresh:runtime` (host-run files: the merge needs the user's recorded answer for this commit).

```
feat(worker): start a Docker worker's claude in its task worktree

The agent container now starts with the task worktree as cwd and
CLAUDE_PROJECT_DIR (main checkout kept as an additional directory).
Hooks and deny rules come from a per-launch managed settings file
mounted read-only (survives disableAllHooks, probed), with the launch's
guard env pinned; filtered settings.local.json overlays are mounted
read-only, symlinked or tracked overlay targets refuse the launch.
The launch record gains launch_dir so a pre-change worker resumes in
its old layout. enable-task-routing writes to main; injected notes
cover the three layouts. Plugin 0.16.94.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
```
