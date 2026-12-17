# The full test suite is green inside a Docker worker, so a worker's tested run no longer fails on tests that pass on the host

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Task 292's merge-turn report (r245) ran the full verification inside its Docker worker and found 13 tests that fail there on the base commit 5861f6ca as well, while the same suite passes on the macOS host (the user's host run on 292 had only 292's own failure). They are: approval-guard-316-round3.test.ts, 3 tests (recursive zsh glob); pinned-refusal-289.test.ts, 4 tests; planted-git-289.test.ts, 5 tests (the `$'\x67it'`, `$'\x2dc'` and `git help --web` controls); verify-runs.test.ts, 1 test (just verify-stats). The 3 landing-212 git-identity failures are already task 318's and are out of scope here. Also seen: planted-git-289's 4 'per-call drivers: a pinned merge ... stops on the conflict' tests failed only under the full parallel run in the container and passed alone; check whether they are timing-sensitive and fix that if so. For each failing test, first find the actual cause in the container (zsh version or options, git version, a missing tool, PATH, locale, a host-only assumption in the test). Then fix it where it belongs: the worker image (an installed tool or version, which changes the image build), the test's own setup, or the product code when the container exposes a real bug (a guard that behaves differently under the container's shell or git is a security finding: stop for the manager before changing guard behaviour). Never skip a test because it runs in a container, and never loosen an assertion. Code, tests, possibly the worker image definition, and a plugin patch bump only if anything under plugins/ changes.

## Acceptance criteria

- [ ] The done report names the cause of each of the 13 failures and where it was fixed.
- [ ] Inside a Docker worker, the four files run green on the task's commit; the 4 planted-git-289 merge-driver tests pass in a full parallel run there too, or the report shows they were never timing-sensitive.
- [ ] On the macOS host the same four files still pass, with no assertion loosened and no container-only skip.
- [ ] Any guard behaviour change was agreed with the manager first and has its own test.
- [ ] If anything under plugins/ changed, plugin.json has a patch bump.
- [ ] Full verification green at the landing, apart from named unrelated failures (318's landing-212 if it has not landed yet).

## Touched surfaces

- apps/maestro/test/core/approval-guard-316-round3.test.ts
- apps/maestro/test/core/pinned-refusal-289.test.ts
- apps/maestro/test/core/planted-git-289.test.ts
- apps/maestro/test/core/verify-runs.test.ts
- possibly the worker image definition (Dockerfile) and guard code under apps/maestro/src/core
- plugins/maestro/.claude-plugin/plugin.json (version, only if plugins/ changes)
- parallel OK with 318 (different test files); with 319, 320, 321 whoever merges second re-bumps the plugin version

## Blocked by

- `292-a-docker-worker-starts-in-its-own-task-worktree-without-losing-the-guards-it-has-while-it-starts-in-the-main-checkout.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q051 (2026-12-17T03:17:14.477Z)

Question:

> # Question from worker 322 (containerized-workers-322)
>
> The orchestrator's Step 2 runs `maestro-task-status.cjs excluded worktree`. In this Docker worker it printed a `! ` line, a command the user must run themselves:
>
>     ! node /home/worker/.claude/plugins/cache/maestro/maestro/0.16.94/scripts/maestro-task-status.cjs --project /Users/samueldaigle/Documents/gits/maestro worktree "322-the-full-test-suite-is-green-inside-a-docker-worker-so-a-worker-s-tested-run-no-longer-fails-on-tests-that-pass-on-the-host.md"
>
> This container already started in its own task worktree: /Users/samueldaigle/Documents/gits/maestro-task-322, on branch task-322 at e604190b, with node_modules installed.
>
> The user asks: why do they have to run this command at all?
>
> What I need decided: is this hand-off still required when the worker already sits in its task worktree, or can I skip it and go on to dispatching @backend? Otherwise I will wait for the user to run it.
>
> Side note: the installed plugin is 0.16.94 and the project runtime is 0.16.96. The printed command uses the older plugin path.

Answer:

> Manager answer to q051.
>
> Don't skip the step. The worktree command is what records your claim on task 322: the epic still shows it as [ready], not claimed by you. Your worktree is already in place, so the command will adopt it and create no second one.
>
> You are in a container, which has no host Seatbelt sandbox, so the `!` in the printed line is meant for host sessions and does not apply to you. Run the printed command yourself, without the leading `! `, exactly as printed and alone in the call. Then go on to dispatching @backend.
>
> If it is refused, or fails for any reason, don't try another way. Send me the exact output as a question and I will hand the step to the user.
>
> The installed plugin (0.16.94) is older than the project runtime (0.16.96) because the worker image ships that copy. Noted: I'm recording it as a post-mortem item, and you don't need to act on it.

## Manager direction (m072, round 1: on-track)

- **Question 1 (bash globstar trailing-`**` form with zsh present): not in 322.** The user's r268 decision covers the missing-zsh case only. The manager records the trailing form as a separate finding and raises it with the user. Leave it unchanged here.
- **Plugin version:** main is now at 0.16.98 (319, 321 and 323 merged). At your merge turn, bring main in and re-bump the patch above main's version; do not keep 0.16.97.
