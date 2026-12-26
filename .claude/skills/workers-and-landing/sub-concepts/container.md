# The worker container

How `worker-runtime.ts` plans a container, and what depends on that plan. The commands are in
[Epics](../../task-queue/sub-concepts/epics.md).

## Mount order is meaning

A later mount wins over an earlier one, so moving a line in `workerMounts` changes what a worker can write.

| Order | Mount | Access |
| --- | --- | --- |
| 1 | The repository | read-only |
| 2 | `SHARED_WRITABLE_DIRS`: task files, epics, task scopes (`managed-tasks`), channels, sessions, metrics, logs | writable |
| 3 | `READONLY_PATHS`: settings, scripts, hooks, `.git`, its hooks and config | read-only |
| 4 | `GIT_WRITABLE_PATHS`: objects, refs, logs, lfs, rr-cache | writable |
| 5 | `.git/worktrees`, then this worker's own entry | read-only, then writable |
| 6 | `packed-refs` and the default branch's ref file | read-only |
| 7 | The worktree | writable |
| 7a | `292`: main's filtered `settings.local.json` over the worktree's own git-ignored copy, and (ignored-mode install only) the container `settings.json` copy over the worktree's untracked one; each only if the target exists and never in an agent-free step | read-only |
| 7b | `292`: the per-launch managed settings file over `/etc/claude-code/managed-settings.json` (not in an agent-free step) | read-only |
| 8 | Approvals | read-only |
| 9 | Transcripts (target keyed on the claude's start folder), module folders, the pnpm store | writable |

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

## Where the claude starts (`292`)

A task with a number starts its claude in its own worktree: `-w <worktree>` and
`-e CLAUDE_PROJECT_DIR=<worktree>` (`CLAUDE_PROJECT_DIR_ENV`). A task with no number keeps the repo root.
Prepare and install steps stay at the repo root. `permissions.additionalDirectories` is the folder the claude
does NOT start in: the main checkout for a worktree start. Session state stays in the worktree
(`hookProjectDir`); channels, the task queue and the shared records resolve to the main checkout
(`channelRootRef`, `mainCheckoutRoot`, the `294` mechanism, identical to a host worker's); the guards read
main's `maestro.json` for a confirmed worktree (`gateProjectConfig`, `289`).

- **The launch record's `launch_dir`** (`task-worktree` | `repo-root`, `merge-trust.ts`) is written by a fresh
  launch. `run --resume` reads it: a record with no field (a worker from before `292`) or no readable record
  resumes in the OLD layout (`-w <repo>`, no `CLAUDE_PROJECT_DIR`, `containerTranscriptDir(repoRoot)`, herdr
  state under that key). The container transcript folder and the herdr state file are keyed on the start
  folder; the host's kept transcript folder is unchanged (keyed on the main checkout and the worker's name).
- **Protections come from managed settings, not the project's files.** The launcher writes one managed settings
  file per launch (baked `managedSettingsJson()` plus Maestro's hooks by absolute quoted path under main's
  read-only `.claude/scripts`, `launchManagedSettingsJson`) and bind-mounts it read-only over
  `/etc/claude-code/managed-settings.json`. A single-file bind is safe here because the file is written once in
  the launcher's own temp folder and never renamed during the run. Managed settings are the one scope a project
  file cannot override, and a probe showed managed hooks KEEP firing when a project file sets
  `disableAllHooks`. `MAESTRO_WORKER_HOOKS=project` stays.
- **The managed file is not enough alone (`406`).** An organization's remote managed settings outrank the mounted
  file, and by default only the highest-ranked managed source is used, so its `hooks`, `permissions` and
  `claudeMdExcludes` replace the file's. The launch's `--settings` override (`containerSettingsOverride`) therefore
  carries the same protections: `managedSettings()` (sandbox off, the guardrails exclude, the secret-file deny rules),
  `disableAllHooks: false` set explicitly, and Maestro's hooks from `containerProjectHooks`, the same output the
  managed file holds. Claude Code drops a duplicate hook by its command string, so both use that one function.
  Not tested live: `allowManagedHooksOnly` and real remote managed settings.
- **Probe difference.** `docs/291` say a host worktree session loads main's `settings.local.json`; the container
  session did NOT (its project folder is the worktree, whose `settings.local.json` is a different file). So the
  launcher mounts main's filtered copy over the worktree's git-ignored one (only if it exists).
- **Accepted trade-off.** The worker can edit its worktree's tracked `settings.json`. The user accepted this ONLY
  because Maestro's hooks survive `disableAllHooks` (the managed file and the `--settings` override both set it
  `false`, `406`): a worker may change its own permission rules, status line, env and add hooks, and nothing else.
  The proof that hooks run (below) detects hooks that do not run; it does not stop a session that forges the files. Never mount over the worktree's tracked `settings.json` or scripts (it shows in
  `git status` and breaks a rebase).
- **A tracked worktree `settings.json` with the read block REFUSES the launch** (`worktreeSettingsPlan`), naming
  the fix: move the key to `settings.local.json` or the user settings. No override can turn that block off.
- **Overlay targets are checked at every launch and resume (review of `292`).** The worktree is writable by the
  worker, so before any file is mounted over `<wt>/.claude/settings.local.json` or `<wt>/.claude/settings.json`
  the launcher `lstat`s each component from the worktree down and compares the realpath. A link anywhere on the
  path REFUSES the launch (a link to `<main>/.claude/scripts/maestro-approval-guard.cjs` would otherwise get the
  filtered JSON mounted over the guard). "Tracked" is `git ls-files --error-unmatch`: only exit status 1 means
  untracked; any other status or a spawn error REFUSES. A tracked `settings.local.json` also refuses (the mount
  would show as a change); a tracked `settings.json` is never mounted over (read block: refusal, as above). The
  old layout (`launch_dir` `repo-root`) mounts no overlay inside the worktree at all.
- **Guard variables are pinned in the managed settings `env`** (`launchEnvPins`). A worker can edit `env` in its
  worktree's tracked `settings.json`, and managed settings win over project settings, so the launcher writes the
  launch's own values into the managed file after building the run args. The list is read off those args,
  limited to names in `launcherEnvNames()` in the `MAESTRO_*`, `GIT_*` and `CLAUDE_GUARDRAILS` families
  (`MAESTRO_WORKER_RUNTIME`, `MAESTRO_WORKER_HOOKS`, `MAESTRO_APPROVALS_DIR`, `MAESTRO_WORKER_BASE`, ...), never a
  name passed without a value (the token). The managed file is now mounted at every agent launch, with the hooks
  only when `projectHooks`. NOT probed: whether a project `env` could override a process variable set by
  `docker run -e`; the pin removes the need to know.
- A tracked `settings.json` that still holds old project-form Maestro hook registrations runs the worktree's
  writable scripts in addition to the managed ones (duplicate firing is out of scope; the managed hooks still guard).

## The image tag

The tag is a hash of exactly what `imageTagInputs` returns. **A change to the Dockerfile or a baked file
that is not one of those inputs must bump `layout`**, or existing images are reused and the change never
arrives. Not inputs: the herdr state script, the content of the baked `claude.json`, the just package
version, and a marketplace's content (only its `source` counts: the project's declared source when `extraKnownMarketplaces` names one, else the host's).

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

`worker-services.ts` (its pure config is `worker-services-config.ts`, `368`) runs a worker's `worker_services` as their own compose project, one per worker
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

## Hook registration (`290`, moved to managed settings by `292`)

A container's Maestro hooks are registered by the launcher, not read from the image's plugin folder:

- Each Maestro hook is registered in the per-launch managed settings file (`launchManagedSettingsJson`, with
  `containerProjectHooks`) and in the launch's `--settings` override (`containerSettingsOverride`, `406`), by its
  **absolute, quoted** path under the main checkout's `.claude/scripts`. That folder is mounted read-only
  (`READONLY_PATHS`), so the protection is the mount, not the plugin copy.
- The launcher sets `MAESTRO_WORKER_HOOKS=project` (with `MAESTRO_WORKER_RUNTIME=docker`). Only that pair makes
  the plugin copies in the image stand down, except the three deny-only guards (`containerRunsProjectHooks`,
  `hook-arbitration.ts`; `406`).
- The mounted `settings.json` is a copy without the rev-parse Maestro registrations (`containerSettingsCopy`).
  Without them the command would resolve to the writable task worktree's `.claude/scripts` from the worker's cwd.
  Other project hooks are kept.
- This form is used when the main checkout has the scripts (`projectHooks`). Other settings, the read block
  and the herdr hooks are unchanged.
- The three deny-only guards (approval, secret, channel write) keep their plugin copies running in the image
  too (`406`); the other hooks' plugin copies stand down as before.
- A container started before this change keeps the old hook form until it is relaunched with `run --resume`.
  Its mounts and settings are set when it starts.

## Proof that the hooks run (`406`)

Registration shows what was written, not what Claude Code loaded. `worker-hook-proof.ts` checks for a result only a hook that ran can leave (Docker only; on the host both checks return at once):

- **Start mark.** The session-start hook writes `start-mark.json` (`writeStartMark`) naming its container's claude
  process, the container's pid 1 and the boot id. `startStepRefusal` waits up to 3 seconds for it; without it the
  start step prints a STOP line and no start skill runs.
- **Recent tool call.** `commitStopRefusal` requires a line `maestro-session-log` wrote in the last 120 seconds, and
  not older than the mark. It guards `approval-check` and `approval-request`, before any other answer. A refusal
  says to run the command once more alone, and if refused again, to stop and report.

Limits, which a reader would otherwise rely on the opposite of:

- The proof detects hooks that do not run. It does not stop a session that forges the files, which it can write.
- A resumed worker does not necessarily rerun the start step, so hooks that are off may only show at the commit stop.
- The human review and merge stops are not checked.
- `allowManagedHooksOnly` and real remote managed settings were not tested live.

## The image check and record (`355`)

- The image build writes `.image-record.json` (tag and tag inputs) in the project's workers cache folder (`imageRecordPath`, `writeImageRecord` in `worker-image-record.ts`). Written through a temp file and rename, never followed through a link.
- `image --check` is the read-only question `ready` asks before it prints `[spawn]` lines: it reads the record and computes the tag as `run` does, and never calls docker. No record means `unknown`, never `current`. A record naming another tag means `stale`, with the build command and the changed inputs.
- `ready` prints the check's lines before the launch lines, and only when a `[spawn]` line launches a Docker worker. A host runtime leaves `ready` as it was.
- Known limits: the first `ready` after this change says `unknown` until the next build writes a record; an image removed outside the plugin still reads as `current` here, and only the launch's refusal (a `launch-failed` inbox entry) catches it.

## Prune and the lock

- `planPrune` (`worker-prune-plan.ts`) removes nothing when the current tag is unknown. It removes only images with this project's
  label and the same repository name. An unlabelled image is skipped with a `docker rmi` command to run.
- A failed docker query exits 1. No docker, or no daemon, exits 0 and says so.
- A prune that removes the image the record names also removes `.image-record.json` (`pruneImageRecord`, `355`).
- The lock is a folder. A waiter gives up after 45 minutes; a live holder keeps it with no limit. A dead
  process id makes it stale, as does having no owner for 5 seconds. Process ids only mean something on
  one machine.
- **After waiting for the lock, check again** whether the image is still missing: the previous holder may
  have built it.
- In the app, `worker-launcher.ts` runs the script through Electron, which needs
  `ELECTRON_RUN_AS_NODE=1`.

## The pinned image build and prune (`339`)

`maestro-worker-runtime.cjs --project <main> image` and `... prune` are sandbox exclusions
(`worker-image`, `worker-prune` in `protected-plugin.ts`, exact entries, floor 0.16.108), so the manager
builds and prunes itself. `applyExcludedRun` hardens the run (env, git spawns, main checkout only). The script
then:

- **Refuses anything but the bare forms**: `image` takes no argument (no `--with-package`, no
  `--build-cache`); `prune` accepts only `--dry-run` and `--json`; every other command refuses.
- **Builds only committed image inputs.** `committedImageInputs` (`worker-image-inputs.ts`) reads
  `maestro.json`'s `worker_image`, `verify_command` and `worker_skip_plugins` from the default branch's
  commit (`teardownConfigRef`) and refuses when the working tree's values differ; the `worker_image.dockerfile`
  fragment must be committed there with the same text. The decision and its reason: [SKILL.md](../SKILL.md),
  "The pinned image build refuses a working tree that differs".
- **Keeps the build context out of session-writable folders.** The context folder is made by
  `makeScratchObjects(..., "maestro-worker-image-")` (outside every writable root, 0700, link-checked). A
  plugin `installPath`, a non-directory marketplace folder or `~/.docker` inside a writable root refuses, as
  does `DOCKER_CONFIG` set.
- **A local-directory marketplace is built from the installed copies.** When a `directory` marketplace's source
  folder is session-writable (this repository installing maestro from its own checkout), `withCacheMarketplaces`
  sets `fromCache` and drops its `dir`: `writeBuildContext` writes a `.claude-plugin/marketplace.json` made by
  `cacheMarketplaceJson` (name, owner, one `./plugins/<name>` entry per pinned plugin) and copies each plugin
  from its install folder (the protected cache copy the other pinned commands run from). The source folder is
  never read. Checked with `claude plugin validate` and `marketplace add` + `install` in a throwaway HOME
  (Claude Code 2.1.352); not checked in a real container build. The tag is unchanged (a marketplace's content
  is not a tag input), so a plain build of the same tag carries the full source folder instead.
- **A declared marketplace source is baked into `known_marketplaces.json` (`393`).** `declaredMarketplaceSources` reads `extraKnownMarketplaces` from the project's `settings.json` then `settings.local.json` (a later file wins; a `directory` declaration clears an earlier one). `knownMarketplacesJsonFor` writes that declared source with the container install location, so Claude Code in the container finds nothing to reinstall at start. A differing source makes it reinstall over the baked folder, which replaces the files a `directory` plugin loads from. Not covered: a project that declares a marketplace as `directory`; the host's source is still written there.
- **Refuses a program in a writable folder.** `pinnedToolCheck` (`protected-plugin.ts`) runs before anything
  is spawned (`applyExcludedRun` itself runs git): `docker`, `git`, `node` and `claude` are looked up along
  `PATH` as the system would, plus the running node, and refused, naming the program and its path, when the
  real path (links followed) is in a folder a session can write. The run then keeps only `PATH` entries
  outside those folders (relative entries dropped), so a program planted there later is never found.
- **Refuses a link on the lock path** (`linkOnPath`): `.locks` sits in an `allowWrite` folder. A swap after
  that check is the accepted `310` race.
- **Prune without compose.** The pinned prune skips `pruneWorkerServices`, since the epic state it reads is
  session-writable, and says the plain prune removes those services. Its current tag comes from the committed
  inputs; when they refuse, the tag is null and `planPrune` (`worker-prune-plan.ts`) keeps every image.
- **The run's messages name the pinned form** (`missingImageMessage`/`missingPluginMessage` take the build
  command) only when that exclusion is in effect; otherwise they keep the plain `node .claude/scripts/... image`
  line the user runs with `!`.
- **Still read from the working tree**: package-version files, vitest configs, the justfile and
  `enabledPlugins` are still read from the working tree, each through its bounded parser
  (`parsePackageManager`, `pinnedVersion`, `KNOWN_HOOK_PACKAGES`).
