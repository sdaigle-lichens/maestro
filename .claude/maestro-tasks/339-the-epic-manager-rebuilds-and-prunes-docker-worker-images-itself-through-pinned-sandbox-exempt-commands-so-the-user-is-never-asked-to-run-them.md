# The epic manager rebuilds and prunes Docker worker images itself, through pinned sandbox-exempt commands, so the user is never asked to run them

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today the manager's sandboxed session cannot reach the Docker socket, so `maestro-worker-runtime.cjs prune` prints "docker could not be reached" and does nothing, and a stale worker image is found only when a launch fails, after which the user rebuilds it with `!` (it happened when 331 was first launched on 2026-12-17). Task 330 solved the same kind of problem for `docker-merge` and `finish-worker` with pinned sandbox exclusions: an exact command naming the installed plugin's copy, with `--project <main checkout>`, that a session cannot edit (EXCLUDED_IDS in protected-plugin.ts, written into the project's sandbox excludedCommands by the install and `/maestro-update`). Add two more pinned exempt forms the same way, `image` and `prune`, so the manager runs both in its own session. Both forms use Docker only and run no project command.

Security, part of this task: access to the Docker socket is close to host root, so the exempt forms must not build or run anything a sandboxed session can choose. The prune already removes only images labelled for this project and never an image a running container uses; keep that and test it through the pinned form. The image build reads project input: `.claude/maestro.json` `worker_image` (apt packages, toolchains, and `dockerfile`, a fragment of RUN/ENV/ARG instructions from task 286). A sandboxed session can write those files in the working tree. The pinned build must read them only from what is committed on the default branch (for example through git, not the working tree), or refuse when the working tree copy differs from the committed one, naming the file. The build context must hold nothing else from a folder a session can write. Decide which of the two the build does, and write the decision and its reason in the guard-design or workers-and-landing skill. If that choice needs a trade-off beyond this, stop and ask (it is a security trade-off, the user's to decide).

Stale image: when the launcher finds the worker image missing or out of date (a plugin version bump or a Claude Code upgrade gives a new tag), `ready` or the launch says so before the worker starts, and the manager skill tells the manager to run the pinned `image` form itself, then launch, instead of handing the user a `!` line. The image build can take minutes: the manager runs it with a long timeout. The user's own `!` commands keep working unchanged.

Update the maestro-manager skill (Spawning workers, its one-time setup and Cleaning up after a finished worker) so the rebuild and the prune are the manager's own steps, and the token setup (`claude setup-token`) stays the user's. Code, tests, skill text, a plugin version bump (patch), rebuilt libs and the tracked runtime refresh are all part of this task.

Added 2026-12-17 with the user (post-mortem p071), the worktree clean-up gap seen after both 330 and 331: the sandboxed `finish-worker` runs `git worktree remove`, which deletes the worktree's files (its `.git` file included) and then fails on the read-only `.git/worktrees` entry, leaving a prunable worktree. The sandbox-exempt `finish-worker` then refuses it ("not the task's own verified worktree"), and 331's missing-folder fix does not cover it either, because Finder recreated a `.DS_Store` in the emptied folder. Fix: when the sandbox would block the removal (the `.git/worktrees` entry is not writable), the sandboxed `finish-worker` does not start `git worktree remove` at all; it keeps the worktree intact and names the exempt form for the manager to run. The exempt form also treats a task-path folder holding only OS junk files (the same names as 331's merge ignored-paths rule: `.DS_Store`, `Thumbs.db`, `desktop.ini`) like a missing one: it deletes those files, prunes the stale entry and deletes the merged branch. Any other content still refuses. The manager skill says the manager runs the exempt form itself.

## Acceptance criteria

- [ ] A pinned sandbox-exempt `maestro-worker-runtime.cjs --project <main> image` and `... prune` exist, are written into the project's sandbox exclusions by the install and /maestro-update like docker-merge and finish-worker, and refuse when not run from the main checkout
- [ ] The pinned image build never uses a `worker_image` setting or Dockerfile fragment that differs from what is committed on the default branch (tests: an uncommitted edit to the fragment or to worker_image is either ignored or refused, by the decision recorded in the skill)
- [ ] The pinned prune removes only this project's labelled worker images and stopped worker containers, never an image a running container uses (tests through the pinned form)
- [ ] A launch or `ready` names a missing or stale worker image before the worker starts, and the manager skill tells the manager to run the pinned image form itself, then launch
- [ ] The manager skill makes the image rebuild and the prune the manager's own steps; the token setup stays the user's
- [ ] The security decision (committed-only input or refusal) is written in a skill with its reason
- [ ] In a sandbox that cannot write `.git/worktrees`, the sandboxed finish-worker leaves the task worktree intact (no file deleted) and names the exempt form (test)
- [ ] The exempt finish-worker removes a worktree whose folder at the task's expected path holds only OS junk files (deletes them, prunes, `branch -d`), and still refuses a folder with any other content (tests)
- [ ] Plugin version bumped (patch), libs rebuilt, refresh:runtime run for the worktree, the parity test passes, and the full verification at landing is green

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts
- apps/maestro/src/core/worker-prune.ts
- apps/maestro/src/core/protected-plugin.ts (EXCLUDED_IDS)
- apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts
- plugins/maestro/scripts/lib/*.cjs (generated)
- .claude/scripts mirrors (generated)
- plugins/maestro/skills/maestro-manager/SKILL.md
- .claude/skills/workers-and-landing or guard-design
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel: overlaps 331 on protected-plugin.ts, worker-prune.ts, generated libs and the plugin version; merge order 331 then 332, 332 merges main in its merge turn

## Blocked by

- `331-four-refactors-from-the-containerized-workers-end-scout-one-docker-failure-reason-rule-one-installed-plugin-reader-one-writable-roots-list-one-sync-write-step.md`

## Manager direction

Review m081, round 1, decided by the user on 2026-12-17:

1. **Uncommitted image input: refuse.** Keep the refusal as built (the image keys or the Dockerfile fragment differ from the default branch's commit). The user's `!` command stays the way to build from uncommitted input.
2. **Tools found through PATH: refuse a writable location.** In the exempt image and prune runs, resolve `docker`, `git`, `node` and `claude` through PATH as now. Then refuse, naming the tool and its resolved path, when the real path (links followed) lies inside a folder a sandboxed session can write. Use the same writable-roots check the plugin-folder and DOCKER_CONFIG refusals use. Add a test for each refused tool.
3. **Local-directory marketplace: make it work.** This repo's own install is that case, so a refusal leaves the user running the rebuild by hand here, which defeats the task. Aim for the exempt build to run from the protected plugin cache copy (the one `docker-merge` and `finish-worker` already run from, under the plugins cache), never from the marketplace's source folder, so a local-directory install gets the manager-run rebuild too. If that copy is unsafe or doesn't hold what the build needs, say exactly why in the next brief rather than falling back silently.

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q067 (2026-12-17T19:53:05.652Z)

Question:

> # Task 339: host refresh needed before the commit stop
>
> Task 339's plugin changes are complete: the libs are rebuilt and plugin.json is at 0.16.108. Please ask the user to run this on the HOST:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-339 refresh:runtime
>
> Why: `.claude/scripts` and `.claude/settings.json` are read-only in this container. The parity test fails only because those mirrors are stale.
>
> Without it: I can't present a green parity result at the commit stop, and I'm waiting before asking for the commit approval.
>
> Once it has run, I'll re-run the parity test and the affected tests, then send the commit request.

Answer:

> The user ran the host refresh for task-339 (pnpm refresh:runtime, then restored .claude/settings.json). Re-run parity and the affected tests, then continue.
