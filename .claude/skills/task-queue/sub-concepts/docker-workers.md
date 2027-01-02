# Docker workers

What the queue's commands do when `maestro.json` sets `worker_runtime: "docker"`. How the container itself is planned
(mount order, managed settings, image tag, hook proof, services, the pinned build) is in `workers-and-landing`'s
[container sub-concept](../../workers-and-landing/sub-concepts/container.md); epic commands shared with host workers are
in [Epics](epics.md).

## Launch (`175`)

`ready` prints `node .claude/scripts/maestro-worker-runtime.cjs run --name '<name>' [--model '<m>']
'.claude/maestro-tasks/<task.md>'`, launched from the main checkout. `run` starts `docker run -it --rm --init`
(`--init` reaps orphaned children). `worker-runtime.ts` plans; only the `.cjs` spawns.

- **The repository is read-only (`256`)**, with whole shared folders writable over it (`SHARED_WRITABLE_DIRS`), never a
  per-file mount: records are renamed over, and a rename over a file bind mount fails. Everything else in the main
  checkout refuses writes with "Read-only file system"; `MAESTRO_WORKER_WORKTREE` tells the agent to write the same
  relative path under its worktree. The writes behind the list: `.claude/maestro-tasks/notes/256-main-checkout-writes.md`.
- **Git state (`189`, `281`).** `.git` is read-only except the object, ref and log folders and the worker's own
  `.git/worktrees/<name>`, accepted only when its name equals the worktree folder's AND its `gitdir` back-pointer resolves
  to that worktree. Otherwise, including a git numeric-suffix name, the launch is refused. Only an agent-free step
  (prepare, install) may mount `.git/worktrees` writable, and only while the own entry is missing.
  `gc.worktreePruneExpire=never` is set by environment on every step, so `git gc --auto` never prunes a registration
  that looks missing.
- **The worktree mount point (`186`).** The launcher creates it empty and removes it on exit when still empty (kept when
  docker exits 125 and the path already existed: a running worker may own it). In the container `worktree` accepts the
  empty directory, uses `--no-track` (`.git/config` is read-only) and starts from `MAESTRO_WORKER_BASE`, the host's
  default-branch commit at launch. An approval check without `--commit` compares against the task worktree's `HEAD`.
- **Token.** `CLAUDE_CODE_OAUTH_TOKEN` comes from `~/.config/maestro/worker-token`, passed by environment name only, never
  printed or in argv. A missing file stops the launch.
- **Git identity** is passed as `GIT_AUTHOR_*`/`GIT_COMMITTER_*` at launch, so no image layer holds it.
- **`MAESTRO_WORKER_INSTALL_FOLLOWS=1` (`220`)** is set only on the prepare step, when the launcher's own install follows:
  `worktree` then prints one line instead of the host-only "install the dependencies yourself" STOP block.
- **Hook proof (`406`).** The start step refuses without the session-start hook's mark, and `approval-check` and
  `approval-request` refuse the commit stop without a tool call logged in the last two minutes. The worker then stops and
  reports to the manager.
- The herdr socket is never mounted: pane input from the manager is the only control channel.
- **Accepted limits.** Agent-typed git reads can see stale state, and files the host replaces by rename can stay stale.

## Dependencies (`216`)

- `prepareContainerDependencies` runs `worker-worktree` in a throwaway container first (git refuses a worktree over a
  mount point), then the install with each package folder mounted over its `node_modules`. The worker's run adds the same mounts.
- Host folder: `~/.cache/maestro/worker-modules/<project>-<hash8>/<worker>/`, one subfolder per package (`root`, else the
  package path with `/` as `__`). Packages come from `pnpm-workspace.yaml`, else `workspaces`. The host's own
  `node_modules` is never mounted over.
- Commands (`installCommandFor`): pnpm `install --frozen-lockfile --store-dir /pnpm-store` (the only one with a store
  volume), yarn `install --frozen-lockfile`, npm `ci`. `MAESTRO_WORKER_NO_INSTALL=1` skips the step.
- **Store variables (`457`).** Every container that mounts the store sets `npm_config_store_dir` and
  `pnpm_config_store_dir`: pnpm 12 ignores the first, older versions the second. Without the one it reads, the worker's
  own install leaves a store folder in the worktree, which blocks the merge.
- **After a merge (`457`).** The merge turn prints the same install for a lockfile the merge changed (see
  [Landing](landing.md)). A worker launched with no install has no store volume, so there that pnpm command fails.
- A failed prepare or install still starts the worker, with a `maestro worker:` line. A prepare that prints a NOT ready
  line stops the launch (`329`).

## Resuming a stopped worker (`188`)

- **Transcript folder.** The conversation is kept on the host at `~/.cache/maestro/workers/<project>-<hash8>/<worker>`,
  mounted over the container's `~/.claude/projects/<start folder key>`. Only that folder: no `~/.claude.json`, plugins,
  settings or token is written there.
- **`run --name <worker> --resume <task.md>`** starts `claude --resume` on the newest `<id>.jsonl` there; with none it exits
  before docker is touched. `ready` and `show` print the command (`resumeCommandFor`) when a transcript exists.
- **Code Mode (`264`).** Saved as `maestro-code-mode` beside the transcript by a fresh launch, before docker runs. A resume
  takes that value, then the worker record's `code_mode` (first write wins, so it can be stale), then `maestro.json`, and
  prints the source. After a non-zero exit it adds a `resume failed: if Claude refused over Code Mode…` line.
- **Adoption fallback** (`worktree-adoption.ts`). A new session may take over the task's worktree only when git lists it as
  a registered worktree of the task's branch and no holder is live. A holder is a session whose worktree pointer names the
  path, or the task's claim holder. Adoption is keyed on the worktree and branch, not on the worker name.
- **Known gaps.** Two sessions adopting one worktree at the same moment are not locked against each other. Worker names are
  sanitized into the folder name (`safeSegment`), so two names can map to one transcript folder.

## Image: lock, contents and recorded settings (`181`, `176`, `179`)

- **Lock.** `image` and a real `prune` take one exclusive lock per project (`worker-lock.ts`) at
  `~/.cache/maestro/workers/<project>-<hash8>/.locks/worker-image`, keyed on the MAIN checkout so a worktree and a second
  manager share it, in no directory a container mounts. A waiter polls for up to 45 min, then exits naming the holder.
  Stale takeover renames the directory aside and puts it back if it turns out to be a different, live lock; release checks
  the owner token. `prune --dry-run` takes no lock.
- **Missing image (`184`).** The refusal names the inputs that changed since the project's newest labelled image.
- **Plugins (`176`).** The image carries the user-scope enabled plugins too. Before a worker starts, `run` probes the image
  and refuses, naming the missing plugin and the fix (rebuild; `docker image rm <tag>` when `image` reuses it). The probe
  shows the directory exists and the settings enable the id, not that Claude loads the plugin.
- **Marketplace copy (`180`)** leaves out `.claude/epics` and `.claude/managed-tasks`: a worker reads the live epic through
  the mounted repository.
- **Toolchain (`179`, `detectToolchain`).** The package manager pinned in `packageManager`, python3 always (hook scripts
  call it), playwright's version and browsers when a `vitest.config.*` uses it, apt packages named in `verify_command`
  (`make`), and `rust-just` when the project has a justfile (`261`). A changed pin rebuilds the image.
- **Readiness on `/maestro`** (`worker-readiness.ts`): `docker info` with an 8 s timeout, and the token file's existence by
  `stat` only. The token file is never opened there, so its contents never reach a log, IPC or the page.
- **Recorded settings.** `addWorker` records `runtime` and `manager_approval` at first record (`??=`); the approval gate
  reads the record, and the live `maestro.json` only for a worker with none.

## Inbox, `watch` and pane replies (`176`)

A containerized worker is not in `ListAgents` and has no `SendMessage` route. Its `report`, `note` and `review-request`
print "no message is needed" (chosen by `isContainerWorker`, `MAESTRO_WORKER_RUNTIME=docker`). A host worker keeps its
`SendMessage` line as a second path (`247`), since it cannot tell whether its manager's doorbell works.

| Piece | What it does |
| --- | --- |
| `watch_epic` (MCP tool, `246`) | The doorbell. Polls the epic's inbox every 5 s, returns the channel flag state and every waiting entry, and sends one channel event per new unacknowledged entry. `413`: the server decides whether a call sends one `kind="test"` event (id named in the result): none with the flag ON, no recorded `channel-blocked` block and a first call for the scope (the doorbell is taken as working, no timer); one with a recorded block, the flag UNKNOWN, or a repeated call (the manager then proves it with a `watch --for 30` timer); none with the flag OFF (launch command, `watch` fallback). Accepted risk: an unrecorded org block drops events silently, and a Docker worker's report waits until the user next writes to the manager. |
| `watch <slug> [--for s] [--interval s]` | Read-only. One line per unacknowledged report or note and unanswered review request, waiting ones first, each once per run. Default 25 min, capped at 29 (under Monitor's 30); a manager with no working doorbell re-arms it. |
| `add-worker ... --pane <id>` | Records the worker's pane; `show` prints it. |
| `send --task <task.md> --file <message file>` (`326`) | Types one `[manager message] <text>` line into the recorded pane (whitespace folded). Manager only, host only; `close-worker`'s pane checks apply; exit 1 for anything but delivered. Never run `herdr pane run` with a message: the approval guard reads the quoted line as a command and refuses it. A NOT-delivered result (here, `review-verdict`, `answer`, `merge`, `merge-turn`) hands the user one `!` line. |
| `[manager message]` marker | Pane input looks like user typing, so the marker says a manager wrote it. A worker never counts marked text as approval. A permission prompt appears in the worker's own pane; a human review follows the approval stop, which sends it to the manager session when `approvals_in_manager` or `manager_approval` was recorded at launch (`452`). |
| Review fallback | A containerized worker with a recorded manager does not fall back to a human review because the manager is missing from `ListAgents`. A host worker does. |

**`pnpm refresh:runtime` (`258`, `437`).** The worker runs it itself in its own task worktree, when its plugin changes are
complete and before the review, again after a later fix that changes plugin files, and in its merge turn whenever plugin
files or their sources changed on either side (after resolving sources, `plugin.json` and `.claude/maestro.json`, before
its commit and `tested`). In the container `scripts/refresh-runtime.mjs` passes the installer's `--skip-settings`
(neither settings file, git exclude nor git hooks), refuses any checkout but `MAESTRO_WORKER_WORKTREE` (a linked worktree)
and a `maestro.json` with conflict markers, and exits 2 with the exact host line `pnpm --dir <worktree> refresh:runtime`
only when what the install plus the `353` strip would leave in the tracked `.claude/settings.json` differs from the
file. Then it re-runs the parity test and the affected tests, not the full verification (`298`). Who to ask for that host line: a worker whose questions go to its manager files it as a `question` to the manager; any other worker in an epic with a manager reports it to the manager first; with no epic or no reachable manager, ask the user. The full instruction is in land-the-task
step 5. When several requests wait at once, the manager gives the user one `!` line joining the commands with `&&`, in
merge-plan order (`372`).

## Finish and prune (`180`)

- **`finish-worker`** on a Docker worker also removes its compose project (containers, volumes, networks; `287`) even when
  the worktree is kept, its modules folder and its transcript folder. A normal exit only stops the services and keeps data.
  `close-worker` must run first.
- **The sandbox-exempt `finish-worker`** (`447`) also removes a finished host worker's task worktree and branch, git
  only; it is not Docker-only: [Pinned finish-worker](../../workers-and-landing/sub-concepts/host-commands.md#pinned-finish-worker).
- **`prune [--dry-run]`** (`worker-prune-plan.ts`) removes stopped worker containers, this project's superseded images and
  the services of workers no longer recorded. An image goes only when its `maestro.worker.project` label matches; an
  unlabelled one is listed as `skipped` with its `docker rmi` line. Exit 0 when Docker is absent or unreachable (the line
  says nothing was checked), 1 when a removal is refused or a query fails.
- `282`: a successful `image` build also prunes this project's superseded images, never the shared build cache
  (`prune --build-cache` does).

## Safety (`191`)

- **Branch refs.** The launcher writes a `reference-transaction` hook, mounted read-only. In a container it rejects any
  update under `refs/` except the worker's own `task-NNN` (`MAESTRO_WORKER_BRANCH`) and the rebase, stash, bisect and
  worktree refs. The default branch's loose ref and `packed-refs` are mounted read-only, so it is refused even without the hook.
- **Leftover pseudo-refs (`199`).** Deleting `CHERRY_PICK_HEAD`, `REVERT_HEAD`, `REBASE_HEAD` or `AUTO_MERGE` locks the
  read-only `packed-refs` and fails with `Unable to create '.git/packed-refs.lock': Read-only file system`. The hook's
  `aborted` state removes the files itself, so the message is expected (`REF_GUARD_LOCK_NOTE`, once per launch).
- **Stale shared files.** `status.json`, `state.json` and every task body are checked by stamp (`200`; see
  [Task files](task-files.md), "Stamping"). A container refuses a stale one with `out of date in this container` and writes
  nothing, so a manager direction added by hand is refused until the host runs `sync`. The exceptions are in
  [Stale container view](../SKILL.md#stale-container-view-221).
- **Not stopped by the hook:** a process that unsets `MAESTRO_WORKER_RUNTIME`, runs `git -c core.hooksPath=...`, or writes
  a loose ref file under the writable `.git/refs/heads/`.
- `refs/remotes/*` stays blocked by the user's decision, so `git fetch` and `git tag` fail in a container.
- Mounts, hooks and settings are fixed at launch: a worker started before a launcher change keeps the old ones until it
  is relaunched or resumed.

## Not verified on real Docker

Covered by tests only: in-container plugin loading, worktree trust and the inbox-write prompt; the read-only repository
root; `just verify` in a container and pnpm store reuse; `claude --resume` with only the transcript folder mounted; the
ref refusals; what a running container does when its pane closes. `apps/maestro/scripts/check-worker-verify.sh`
(user-run, `! bash ...`) builds the image and runs `verify_command` in it.
