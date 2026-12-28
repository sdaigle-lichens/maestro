# The worker container

How `worker-runtime.ts` plans a container, and what depends on that plan. The commands are in
[Epics](../../task-queue/sub-concepts/epics.md). Image tag, Dockerfile fragment, image record, prune, the lock and
the pinned build: [Image build](image-build.md).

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
  `317`: folders are compared by realpath and the answer is spelled under the given root, so a repository
  reached through a symlink (macOS `/tmp`) launches. Known, unhandled: a host worktree created
  through a symlinked root and then mounted into a container.
- **The `reference-transaction` hook** lets a worker move only its own branch, plus the stash, rewritten,
  bisect and worktree refs. It never replaces a user's own hook; in that case other branches are not
  protected. A "Read-only file system" message about `packed-refs.lock` is expected.
- **Turborepo saves nothing in a container (`423`).** The main checkout is mounted read-only, and turbo's
  `.turbo/cache` for a linked worktree is in it. A run that executes the tests therefore leaves no new cache entry
  there. Reproduced on the host, not in a live container. With the folder present, the run succeeds and the backend
  report says it prints `WARNING IO error` (not in any note). With it missing, turbo fails with `failed to create
  directory .../.turbo/cache` (`notes/351-suite-red.md`). `verify-runs.mjs` reads the test log for this (`cacheRule` 2).
- **The container user is the host user's uid and gid (`423`).** The image runs `USER ${uid}:${gid}`
  (`worker-runtime.ts`, the Dockerfile fragment), so the worker is root only when the host user is root. A test that
  depends on root (chmod-based cache checks) must check the ids first.

## Launch is up to three containers

1. `-prepare` runs no agent and makes the worktree. It has no module mounts, because `git worktree add`
   refuses a folder that holds a mount point. If the worktree still has no git entry afterwards, it runs
   once more, and the launch stops if that fails.
2. `-install` installs dependencies, without the token. It is skipped when there is no known package
   manager, when `MAESTRO_WORKER_NO_INSTALL=1`, or when the prepare step failed. A skipped or failed
   install does not stop the launch: the worker may then be unable to run the full suite.
3. The agent.

A resume passes `--resume <id>` and drops the task prompt. Code Mode on a resume comes from the kept
conversation's saved value, then the epic's worker record, then `maestro.json`. `resolveCodeModeModel` holds full
model ids: a new model needs an edit there.

**A NOT ready prepare stops the launch (`329`).** `runPrepare` (plugin `maestro-worker-runtime.cjs`) stops before
install when the output holds a `Maestro tasks: worker worktree for <task> is NOT ready: <why>` line
(`prepareNotReadyReason`). A prepare that fails without that line still starts the worker.

**Ignored-mode launch (`222`, `292`).** Prepare copies the ignored task file and `.claude` runtime into the
worktree. That copy is untracked, so the launcher mounts the container `settings.json` copy over it (7a). Checked
by a test only, not by a real container run. Prepare details: `task-queue`'s `sub-concepts/task-claims.md`.

**Host prepare runs unsandboxed (`310`).** `worker-worktree` is a sandbox exclusion, so its writes into an
existing worktree are fd-pinned and refuse links (`guard-design`, row 8 and its section). `git worktree add` still
runs the main checkout's hooks, which is out of scope.

**The read block.** `permissions.blockReadsOutsideWorkingDirectories` wins from any settings file and
`--settings` can't turn it off, so it is removed from the mounted copies. `filterSettingsLocal` also
drops `hooks` and throws on text that isn't JSON. `liftReadBlock` keeps the hooks and mounts the
original when it can't parse it. A tracked worktree `settings.json` with the block REFUSES the launch
(`worktreeSettingsPlan`), naming the fix: move the key to `settings.local.json` or the user settings.

## Hidden user settings (`309`)

Inside the Bash sandbox `~/.claude/settings.json` can be hidden (ENOENT with no `--user-settings` opt-in covering
it). Then:

- **Prepare** writes no advance-branch entry and prints `advance-branch NOT granted` with both remedies: apply the
  opt-in (`maestro-sandbox-allow.cjs --apply --user-settings`), or run prepare on the host with `!`.
- **`image`, `run` and `--print-tag`** refuse with the exact `! node …` host command, because the image tag is
  computed from that file's enabled plugins.
- **`prune`** treats the current tag as unknown and keeps every image.

Rule and per-file states: `task-queue`'s "User settings visibility (`309`)"; the write-grant decision:
`guard-design` row 7.

## Where the claude starts (`292`)

A task with a number starts its claude in its own worktree: `-w <worktree>` and
`-e CLAUDE_PROJECT_DIR=<worktree>`. A task with no number keeps the repo root, as do prepare and install.
`permissions.additionalDirectories` is the folder the claude does NOT start in. Session state stays in the
worktree (`hookProjectDir`); channels, the task queue and the shared records resolve to the main checkout
(`channelRootRef`, `mainCheckoutRoot`, as for a host worker); the guards read main's `maestro.json` for a
confirmed worktree (`gateProjectConfig`, `289`).

- **The launch record's `launch_dir`** (`task-worktree` | `repo-root`, `merge-trust.ts`) is written by a fresh
  launch and read by `run --resume`. A record without the field, or no readable record, resumes in the OLD layout
  (`-w <repo>`, no `CLAUDE_PROJECT_DIR`, `containerTranscriptDir(repoRoot)`, no overlay inside the worktree). The
  container transcript folder and the herdr state file are keyed on the start folder; the host's kept transcript
  folder is keyed on the main checkout and the worker's name.
- **Main's `settings.local.json` is not loaded by a worktree start in a container**, though a host worktree
  session does load it (`docs/291`). So the launcher mounts main's filtered copy over the worktree's own (7a).
- **Accepted trade-off.** The worker can edit its worktree's tracked `settings.json`. The user accepted this ONLY
  because Maestro's hooks survive `disableAllHooks`: a worker may change its own permission rules, status line,
  env and add hooks, and nothing else. Never mount over the worktree's tracked `settings.json` or scripts (it
  shows in `git status` and breaks a rebase).
- **Overlay targets are checked at every launch and resume.** The worktree is writable by the worker, so the
  launcher `lstat`s each component from the worktree down and compares the realpath. A link anywhere on the
  path REFUSES the launch (a link to main's `maestro-approval-guard.cjs` would otherwise get the filtered JSON
  mounted over the guard). "Tracked" is `git ls-files --error-unmatch`: only exit status 1 means untracked; any
  other status or a spawn error REFUSES. A tracked `settings.local.json` also refuses (the mount would show as a
  change).

## Hooks and protections (`290`, `292`, `406`)

The launcher registers Maestro's hooks; they are not read from the image's plugin folder.

- **Managed settings.** One file per launch (`launchManagedSettingsJson`: baked `managedSettingsJson()` plus the
  hooks of `containerProjectHooks`, by **absolute, quoted** path under main's `.claude/scripts`), mounted at every
  agent launch. The hooks are included only when main has the scripts (`projectHooks`). The protection is that
  folder's read-only mount, not the plugin copy. A project file cannot override managed settings, and managed
  hooks keep firing when one sets `disableAllHooks` (probed). A single-file bind is safe here: the file is written
  once, in the launcher's temp folder, and never renamed.
- **The managed file is not enough alone (`406`).** An organization's remote managed settings outrank it, and only
  the highest-ranked managed source is used by default. So the launch's `--settings` override
  (`containerSettingsOverride`) carries the same protections: `managedSettings()` (sandbox off, the guardrails
  exclude, the secret-file deny rules), an explicit `disableAllHooks: false`, and the same
  `containerProjectHooks` output. Claude Code drops a duplicate hook by its command string, so both must use that
  one function. Not tested live: `allowManagedHooksOnly` and real remote managed settings.
- **Guard variables are pinned in the managed `env`** (`launchEnvPins`), since a worker can edit `env` in its
  tracked `settings.json`. The list is read off the built run args, limited to names in `launcherEnvNames()` in
  the `MAESTRO_*`, `GIT_*` and `CLAUDE_GUARDRAILS` families, never a name passed without a value (the token).
- **Plugin copies stand down only for the pair** `MAESTRO_WORKER_HOOKS=project` and
  `MAESTRO_WORKER_RUNTIME=docker` (`containerRunsProjectHooks`, `hook-arbitration.ts`), except the three deny-only
  guards (approval, secret, channel write), whose plugin copies keep running.
- The mounted `settings.json` is a copy without the rev-parse Maestro registrations (`containerSettingsCopy`),
  which would resolve to the writable worktree's `.claude/scripts`. Other project hooks are kept. A tracked
  worktree `settings.json` that still holds them runs those scripts in addition to the managed ones (out of scope).
- Mounts and settings are set when a container starts: a change reaches it only through `run --resume`.

## Proof that the hooks run (`406`)

Registration shows what was written, not what Claude Code loaded. `worker-hook-proof.ts` checks for a result only
a hook that ran can leave (Docker only; `fs` and `/proc` only, fails closed):

- **Start mark.** The session-start hook writes `start-mark.json` (`writeStartMark`) naming its container's claude
  process, the container's pid 1 and the boot id. `startStepRefusal` waits up to 3 seconds for it; without it the
  start step prints a STOP line and no start skill runs.
- **Recent tool call.** `commitStopRefusal` requires a line `maestro-session-log` wrote in the last 120 seconds, and
  not older than the mark. It guards `approval-check` and `approval-request`, before any other answer. A refusal
  says to run the command once more alone, and if refused again, to stop and report.

Limits, which a reader would otherwise rely on the opposite of:

- It detects hooks that do not run. It does not stop a session that forges the files, which it can write.
- A resumed worker does not necessarily rerun the start step, so hooks that are off may only show at the commit stop.
- The human review and merge stops are not checked.

## Worker secrets (`285`)

`checkWorkerSecrets` is the launcher's one reader of `worker_env_file` and `worker_credentials`, before docker, at
every launch and resume. The `/maestro` page's save runs only `parseWorkerSecrets` (shape, reserved names, a path
inside the repository) and never opens either file.

- **A value never reaches an argument list, a message or the app.** The env file goes to `docker run` as
  `--env-file <path>`. A refusal names the setting and a line number, never a value.
- **The credentials folder is mounted read-only as a whole folder** at `/run/maestro-credentials`, so a file the
  host replaces by rename stays visible; each `worker_credentials.env` name is set to a path inside it. Only the
  agent container gets it, not prepare or install.
- Both paths must be outside the repository and every task worktree (`<repo>-task-<n>` siblings too, registered or
  not). The same name in both settings is refused.
- **Reserved names** (ANTHROPIC_*, CLAUDE_*, HOME, PATH, NODE_PATH, every name the launcher sets and its prefix
  family) are read off the real `docker run` builders by `launcherEnvNames`, so there is no list to keep.
- The folder's deny rules (`CREDENTIALS_DIR_PATTERNS`) are baked into every image, set or not, so the setting never
  changes the tag. `maestro-secret-guard.js` spells the same path by hand.
- Every subagent in the container can read the variables, and they may appear in kept transcripts.

## Compose services (`287`)

`worker-services.ts` (pure config: `worker-services-config.ts`) runs a worker's `worker_services` as their own
compose project, one per worker (`servicesProjectName`: `maestro-svc-` + project segment + worker name + a 6-hex
hash of the raw name, so `W.1` and `w-1` differ). **That name must stay the same at start, stop, resume, finish and
prune**, or `prune` loses track of a running worker's services.

- **The compose file is the main checkout's.** A branch that edits its service setup is tested against main's
  version until it lands; `servicesOriginNote` prints that at every start.
- Refused before anything starts: a name that is not a service, `container_name` on a started service
  (dependencies included), `network_mode` on a listed service, Compose older than 2.24 (the `!reset` tag), or no
  compose file.
- The override (`servicesOverrideYaml`) resets published ports, gives fixed-name networks and volumes a
  per-project name, joins the listed services to `maestro_worker_net` with service-name aliases, and labels every
  started container.
- A failed start stops what started, and `runStepsHoldingServices` stops the services when a later launcher step
  throws.
- Stop and remove use plain `docker` filtered on the compose project label, so they need neither the compose
  file nor the override.

## One name per project

`workerProjectSegment` is the folder's name plus 8 characters of a hash of its path. Transcripts, module
folders, the lock and sandbox entries all use it. **Pass the main checkout's root**: a worktree's path
gives another segment, so another lock and empty folders. The pnpm store and the prune label use 12
characters of the same hash.

`removeTaskWorkerModules` finds folders by their `.maestro-task` mark, since a task outside an epic has no
worker record.
