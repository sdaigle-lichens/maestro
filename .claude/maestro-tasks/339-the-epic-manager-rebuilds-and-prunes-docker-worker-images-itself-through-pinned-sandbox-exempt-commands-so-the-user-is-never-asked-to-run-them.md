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
