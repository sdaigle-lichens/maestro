# Report r268: 322-the-full-test-suite-is-green-inside-a-docker-worker-so-a-worker-s-tested-run-no-longer-fails-on-tests-that-pass-on-the-host.md

- Task: 322-the-full-test-suite-is-green-inside-a-docker-worker-so-a-worker-s-tested-run-no-longer-fails-on-tests-that-pass-on-the-host.md
- Written: 2026-12-17T03:27:11.327Z
- From session: containerized-workers-322

# Blocked: worker 322 needs a decision on a guard finding (security)

**Blocked agent:** @backend (task 322). It changed no guard code and no image.

## Status
10 of the 13 failures are fixed in test setup and test-only scaffolding. No assertion was loosened and nothing is skipped. Not committed yet.

| Failure | Cause | Fixed in |
| --- | --- | --- |
| planted-git-289, 4× `$'\x67it'` / `$'\x2dc'` controls | Debian's /bin/sh is dash, which reads `$'...'` literally (on macOS /bin/sh is bash) | test: these calls run with `shell: "/bin/bash"` |
| planted-git-289, `git help --web` control | Debian's git has no HTML docs either, but its message differs | test: the expected message is chosen per platform; both stay exact |
| pinned-refusal-289 ×4 | no git identity: the pinned run drops caller GIT_* variables, and the container has no account-name fallback | test setup: repo-local user.name/user.email |
| verify-runs, `just verify-stats` | scripts/with-verify-slot.mjs labels a run "docker" whenever /.dockerenv exists | test-only override MAESTRO_VERIFY_TEST_DOCKERENV, set by that test |
| planted-git-289, 4 'per-call drivers ... stops on the conflict' | **not timing**: turbo drops GIT_AUTHOR_*/GIT_COMMITTER_*, and the run then has no identity (same cause as above) | test setup: repo-local identity |

## The finding: 3 approval-guard-316-round3 tests (recursive `**` glob)
In `apps/maestro/src/core/approval-guard.ts`, `shellExpand` asks both /bin/bash and /bin/zsh to expand `**`. A missing shell is skipped silently (`ENOENT → continue`); it refuses only when neither shell exists. This container has no zsh, and bash without globstar expands `**` one level only.

Proven in a scratch folder: `bash -O globstar -c 'bash **/run.sh'` runs a planted `a/b/run.sh` (it printed RAN), and the guard returns null (allowed) for it. `shopt -s globstar; bash **/run.sh` is refused. The gap exists on any zsh-less Linux host; macOS catches it only because zsh is present.

## Decision needed
- **(a) Image only:** add `worker_image: { apt: ["zsh"] }` to .claude/maestro.json. The container then matches the host, but zsh-less Linux hosts keep the gap. Proving it needs a host image rebuild and a re-run of the test in a new worker.
- **(b) Guard change**, with its own test: e.g. refuse a `**` word when zsh is missing, or expand with bash globstar on as well. This changes guard behaviour, which the ticket says needs your agreement first.
- **(c) Both.**

Secondary, left untouched: `safeGitEnv` drops the caller's git identity at the start of a pinned run, but the comment on `CALLER_GIT_KEPT` says identity is kept. A user whose identity comes only from env variables loses it in a pinned merge. Tell me whether that is in scope.

This is a security finding and possibly a scope change: please involve the user as you see fit.
