# The worker container

How `worker-runtime.ts` plans a container, and what depends on that plan. The commands are in
[Epics](../../task-queue/sub-concepts/epics.md).

## Mount order is meaning

A later mount wins over an earlier one, so moving a line in `workerMounts` changes what a worker can write.

| Order | Mount | Access |
| --- | --- | --- |
| 1 | The repository | read-only |
| 2 | `SHARED_WRITABLE_DIRS`: task files, epics, channels, sessions, metrics, logs | writable |
| 3 | `READONLY_PATHS`: settings, scripts, hooks, `.git`, its hooks and config | read-only |
| 4 | `GIT_WRITABLE_PATHS`: objects, refs, logs, lfs, rr-cache | writable |
| 5 | `.git/worktrees`, then this worker's own entry | read-only, then writable |
| 6 | `packed-refs` and the default branch's ref file | read-only |
| 7 | The worktree | writable |
| 8 | Approvals | read-only |
| 9 | Transcripts, module folders, the pnpm store | writable |

- **Whole folders are shared, never single files.** A rename over a mounted file fails, and Maestro
  writes by rename. Step 6 uses that failure on purpose to protect the default branch.
- **A mounted file stops protecting once the host replaces it.** A default branch with no ref file of its
  own is covered only by `packed-refs` and the guard hook.
- **Only existing sources are mounted.** Docker creates a missing one owned by root, so
  `GIT_REQUIRED_DIRS` are created first.
- **`worktreeAdminDir` does not trust the worktree's `.git` file**, which the agent can write. It checks
  the entry's name and its back-pointer. No entry of its own means a throw, unless the container runs no agent.
  `317`: the folders are compared by realpath, and the answer is spelled under the given root, so a repository
  reached through a symlink (macOS `/tmp` is `/private/tmp`) launches. Known, unhandled: a host worktree created
  through a symlinked root and then mounted into a container.
- **The `reference-transaction` hook** lets a worker move only its own branch, plus the stash, rewritten,
  bisect and worktree refs. It never replaces a user's own hook; in that case other branches are not
  protected. A "Read-only file system" message about `packed-refs.lock` is expected.

## Launch is up to three containers

1. `-prepare` runs no agent and makes the worktree. It has no module mounts, because `git worktree add`
   refuses a folder that holds a mount point. If the worktree still has no git entry afterwards, it runs
   once more, and the launch stops if that fails.
2. `-install` installs dependencies, without the token. It is skipped when there is no known package
   manager, when `MAESTRO_WORKER_NO_INSTALL=1`, or when the prepare step failed. A skipped or failed
   install does not stop the launch: the worker may then be unable to run the full suite.
3. The agent.

A resume passes `--resume <id>` and drops the task prompt. Code Mode on a resume comes from the kept
conversation's saved value, then the epic's worker record, then `maestro.json`.

**The read block.** `permissions.blockReadsOutsideWorkingDirectories` wins from any settings file and
`--settings` can't turn it off, so it is removed from the mounted copies. `filterSettingsLocal` also
drops `hooks` and throws on text that isn't JSON. `liftReadBlock` keeps the hooks and mounts the
original when it can't parse it.

## The image tag

The tag is a hash of exactly what `imageTagInputs` returns. **A change to the Dockerfile or a baked file
that is not one of those inputs must bump `layout`**, or existing images are reused and the change never
arrives. Not inputs: the herdr state script, the content of the baked `claude.json`, the just package
version, and a marketplace's content (only its `source` counts).

- `detectHookPackages` finds only `KNOWN_HOOK_PACKAGES`. Anything else needs `--with-package`.
- Plugins enabled in the user's settings count too. One that is enabled but missing on the host is
  refused, and `imagePluginProbe` checks the built image.
- **`@builtin` and skipped plugins are left out (`279`).** `gatherImageSpec` drops every `@builtin` id (the container's Claude Code ships it) and every id in `worker_skip_plugins` before pinning, so neither is copied, enabled in the image's user settings, reported missing or part of the tag. `parseWorkerSkipPlugins` refuses a malformed value and any `maestro@<marketplace>` id; an id no settings file enables is ignored. The tag changes only when the carried set changes. The setting is edited on the `/maestro` page.
- **Known gap (`279`):** the project's own `.claude/settings.json` is mounted into the container as is, so it can still enable a skipped plugin there.
- **Credentials are a launch-time mount, never an image input (`285`).** `checkWorkerSecrets` (`worker-runtime.ts`) reads `worker_env_file` and `worker_credentials` before docker. The folder is one whole read-only directory at `/run/maestro-credentials`; a single-file mount would go stale on a host rename. Only the agent run container gets them, not prepare or install. The image's managed settings deny `Read`/`Edit` on that path, so the tag changes once. Same refusal rules as the env file, and a name set by both routes is refused.
- `worker_image` text is checked in `parseWorkerImage` and again in `dockerfileFor`. Since `286` the one
  exception is `worker_image.dockerfile`, a committed fragment of RUN, ENV, ARG and `COPY --from=<image>` lines
  placed before the user is created (`maestro-architecture`'s hooks sub-concept has the rules). Keep both checks.
- **Secret files are excluded in three places that must agree**: `SECRET_FILE_PATTERNS` (deny rules),
  `isExcludedName` (the copy filter) and `dockerignoreText`.

## Compose services (`287`)

`worker-services.ts` runs a worker's `worker_services` as their own compose project, one per worker
(`servicesProjectName`: `maestro-svc-` + project segment + worker name + a 6-hex hash of the raw name, so
`W.1` and `w-1` differ). The compose file is read from the main checkout. Refused before anything starts:
a name that is not a service, `container_name` on a started service (dependencies included), `network_mode`
on a listed service, Compose older than 2.24 (the `!reset` tag), or no compose file. The generated override
(`servicesOverrideYaml`) resets published ports, gives fixed-name networks and volumes a per-project name,
joins the listed services to `maestro_worker_net` with service-name aliases, and labels every started container.
Stop and remove use plain `docker` filtered on the compose project label, so they need neither the compose
file nor the override.

## One name per project

`workerProjectSegment` is the folder's name plus 8 characters of a hash of its path. Transcripts, module
folders, the lock and sandbox entries all use it. **Pass the main checkout's root**: a worktree's path
gives another segment, so another lock and empty folders. The pnpm store and the prune label use 12
characters of the same hash.

`removeTaskWorkerModules` finds folders by their `.maestro-task` mark, since a task outside an epic has no
worker record.

## Hook registration (`290`)

A container's Maestro hooks are registered by the launcher, not read from the image's plugin folder:

- Each Maestro hook is registered in the launch-time `--settings` (`containerSettingsOverride`, with
  `containerProjectHooks`) by its **absolute, quoted** path under the main checkout's `.claude/scripts`. That
  folder is mounted read-only (`READONLY_PATHS`), so the protection is the mount, not the plugin copy.
- The launcher sets `MAESTRO_WORKER_HOOKS=project` (with `MAESTRO_WORKER_RUNTIME=docker`). Only that pair makes
  the plugin copies in the image stand down (`containerRunsProjectHooks`, `hook-arbitration.ts`).
- The mounted `settings.json` is a copy without the rev-parse Maestro registrations (`containerSettingsCopy`).
  Without them the command would resolve to the writable task worktree's `.claude/scripts` from the worker's cwd.
  Other project hooks are kept.
- This form is used when the main checkout has the scripts (`projectHooks`). Other settings, the read block
  and the herdr hooks are unchanged.
- A container started before this change keeps the old hook form until it is relaunched with `run --resume`.
  Its mounts and settings are set when it starts.

## Prune and the lock

- `planPrune` removes nothing when the current tag is unknown. It removes only images with this project's
  label and the same repository name. An unlabelled image is skipped with a `docker rmi` command to run.
- A failed docker query exits 1. No docker, or no daemon, exits 0 and says so.
- The lock is a folder. A waiter gives up after 45 minutes; a live holder keeps it with no limit. A dead
  process id makes it stale, as does having no owner for 5 seconds. Process ids only mean something on
  one machine.
- **After waiting for the lock, check again** whether the image is still missing: the previous holder may
  have built it.
- In the app, `worker-launcher.ts` runs the script through Electron, which needs
  `ELECTRON_RUN_AS_NODE=1`.
