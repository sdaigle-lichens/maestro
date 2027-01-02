# Docker workers: setup, settings and the container's view

Read from the **Docker runtime** paragraph of [spawning.md](spawning.md): before you run a launch line `ready` prints as
`node .claude/scripts/maestro-worker-runtime.cjs run ...`, when the launcher prints a setup, image or
`maestro worker:` message, when the user sets up or asks about the Docker runtime or one of the settings
below, or when a container command refuses with `out of date in this container`. Replying to, merging,
resuming and cleaning up after one Docker worker is [containerized-worker.md](containerized-worker.md).

## Launching a Docker worker

Before the launch, the task file must be committed on the default branch (`462`): the container works from a
worktree of that commit, so a task file still uncommitted or only in the working tree is not there.

With `"worker_runtime": "docker"` (default `"host"`), `ready` prints
`node .claude/scripts/maestro-worker-runtime.cjs run --name '<worker name>' ... '.claude/maestro-tasks/<task.md>'`
instead. Run it the same way, unchanged: it starts the worker in a per-project container, the isolated
runtime (the repo mounted read-only at its real path, except the task's worktree, the shared `.claude/`
records and the parts of `.git` its commits need). A token setup message (no token file) is the user's
step (`claude setup-token`, saved to `~/.config/maestro/worker-token`, `chmod 600`): relay it, record
nothing for that task, and do not retry. A missing or stale image is your step (`339`): run exactly the
line `node .claude/scripts/maestro-task-status.cjs excluded worker-image` prints, alone in its call (the
sandbox exclusion matches only that form), with a 600000 ms timeout, then launch again; when the printed
line starts with `! `, hand it to the user instead. Remote Control stays on you; workers never have it.
The herdr pane is the only control channel to a worker: the container gets no herdr socket.

## One-time setup

1. **The image is yours to build (`339`).** Print its form with
   `node .claude/scripts/maestro-task-status.cjs excluded worker-image` and run exactly that line, alone in
   its call (the sandbox exclusion matches only that form), with a long timeout (the Bash tool's
   `timeout` at 600000 ms: a first build takes minutes). Then launch the worker. It builds the image, or
   reuses it when nothing changed; a plugin version bump or Claude Code upgrade makes it build a new one.
   It runs only from the main checkout and refuses when `.claude/maestro.json`'s `worker_image`,
   `verify_command` or `worker_skip_plugins`, or the `worker_image.dockerfile` fragment, differ from what
   is committed on the default branch: relay its reason (commit the change, or the user runs the plain
   `!` line it names). It also refuses, naming the program, a `docker`, `git`, `node` or `claude` found
   through `PATH` in a folder a sandboxed session can write: relay that too. When the printed form starts
   with `! ` (the exclusion is not in effect: a project not updated since `339`, or an old plugin), hand
   that line to the user instead; `/maestro-update` lets you run it next time. The user's own
   `! node .claude/scripts/maestro-worker-runtime.cjs image` keeps working. Two sessions of the project
   that build or prune the image share one lock, so a second build waits and reuses the first one's image.
2. **The token is the user's step.** The user runs `claude setup-token`, saves the token to
   `~/.config/maestro/worker-token` and `chmod 600`s that file. The token is read at launch and never
   printed or baked into an image.
3. Set `"worker_runtime": "docker"` in `.claude/maestro.json`, or choose Docker on the desktop app's
   `/maestro` page (it also offers the manager-approval switch, the image rebuild and the readiness checks
   for the Docker daemon and the token file).

The launch itself needs no login or first-run screens.

## When a setting takes effect

`worker_runtime`, `manager_approval` and `approvals_in_manager` are recorded for each worker when it is
launched (in the epic's worker record, written by the launcher and kept by `add-worker`). A worker's
stops are approved by the value recorded for that worker, never the live `maestro.json`: turning
`manager_approval` on or off afterwards (in the app or by hand) changes only workers launched afterwards,
so a worker already running keeps asking whoever it was started with. To change it for a task, finish
that worker and launch a new one.

`worker_code_mode` (docker only, default off) is recorded the same way and starts the worker with Claude
Code's Code Mode on; the guardrails and approval gates still apply to every command it runs. It affects
workers launched afterwards only, and a resumed worker keeps the value it was launched with. Code Mode
needs a full model id: with it on, the launcher resolves a model alias in `worker_model` to the full id,
and refuses the launch (before touching docker) for anything else, naming the fix.

## Dependencies in the container (`216`)

Before the worker starts, the launcher makes the task worktree, mounts a container-only `node_modules`
over each workspace package's folder (host-owned folders under `~/.cache/maestro/worker-modules/`, never
the host's own `node_modules`) and installs from the lockfile with a shared pnpm store volume. So a Docker
worker can run the full verification (`just verify`) in its container, and the host's `node_modules` stays
intact. The first start is slower (a full install); later starts reuse the store.
The container's environment names that store too (`npm_config_store_dir`, and `pnpm_config_store_dir` for
pnpm 12), so an install the worker runs itself leaves no store folder in the worktree. When the merge in its
merge turn changes the lockfile, the worker runs the same frozen install again, with the command the turn prints.
`MAESTRO_WORKER_NO_INSTALL=1` skips the install. A failed install prints a `maestro worker:` line and the
worker still starts.

## herdr's sidebar for Docker workers

A Docker worker is listed in herdr's agents pane like a host worker, with its live state: `working`
during a turn, `idle` when it waits for input (including while it waits for its manager), and `blocked`
on a permission prompt or a question to the user. Permission prompts appear in the worker's own herdr tab,
where the user answers them; its reviews and approvals appear in the manager session when
`approvals_in_manager` or `manager_approval` was recorded at its launch.
A resumed worker is tracked the same way. The entry is released when the worker stops, crashes or is
stopped. Without herdr, or outside a herdr pane, nothing is shown and the launch is unchanged. Use the
sidebar to see which Docker worker needs you.

## What keeps a container from acting on a stale or shared view (`191`)

- **Its git commands cannot move the host's branches.** The launcher installs a git
  `reference-transaction` hook in the repository that rejects, inside the container, any ref update
  except the worker's own `task-NNN` branch. It also mounts `packed-refs` read-only, and the default
  branch's ref file when `origin/HEAD` names that branch and the file exists at launch. The launcher says
  when it could not install the hook (a hooks path outside `.git/hooks`, or a hook the project already
  has: it never overwrites one); the read-only mounts still apply then. The hook does not stop a process
  that writes a ref file directly or turns git hooks off: other branches' ref files stay writable.
- **A report counts only the task's own commits.** After the worker merged a host commit newer than its
  launch base (the one you hand over in its merge turn), commits already on the default branch are no
  longer counted as its own.
- **A stale `status.json`, epic `state.json` or task file is refused, never overwritten.** Docker Desktop
  can keep showing the old content of a file the host replaced. A container command that reads one that
  no longer matches the host's last stamp stops with `out of date in this container` and writes nothing.
  This covers the whole task body (a `## Manager direction` you added, a changed acceptance criterion).
  The host stamps every task file when it writes the tracker, when a host git command finishes (`merge`,
  `switch-back`, `rebase`, `mark-merged`, `land-result`; these also re-stamp every epic's `state.json`)
  and when a container launches, so a new container starts current. Until you run
  `maestro-task-status.cjs sync` on the host after a hand edit, an edit made in place is refused in a
  container (its text matches no stamp) and an edit made by rename is invisible to it. A container's own
  Maestro writes (`maestro-task-status.cjs post-mortem`, `maestro-write-tasks.cjs`) re-stamp the file
  they wrote and are never refused; any other edit made inside a container is. Fix a refusal by stopping
  the worker and relaunching it with `--resume`, or run the command on the host. Since `391` every stamp
  carries a copy of the text it names, and `done` (the tracker and its own task file: your answer to its
  question, another task's tracker write), `report`'s tracker read, `post-mortem-add` and
  `approval-request --unreachable` read that copy, accepted only when its sha256 gives the stamp's name, so
  they need no restart; no stamp copy, several stamps or a mismatched copy still refuses. A merge turn you give and an
  approval you record (`approve`, or the user's answer) never need this: the container reads them from new
  files the host writes (plugin 0.16.143 for the turn, 0.16.144 for approvals, on both sides). A container
  newer than the host's plugin refuses an approval as `older-host`: update the host's plugin, record the stop
  again, then relaunch the worker with `--resume`.
