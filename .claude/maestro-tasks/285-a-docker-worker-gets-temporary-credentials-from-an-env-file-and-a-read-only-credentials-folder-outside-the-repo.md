# A Docker worker gets temporary credentials from an env file and a read-only credentials folder outside the repo

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Motivation: an infra step in a Docker worker (for example terraform or the aws CLI in acces-portail-email or bxl-racinette) needs temporary, least-privilege cloud credentials, and today the only route is the project's dot-env file, which the agent cannot name in a command. Add two optional, opt-in settings in .claude/maestro.json, read at every launch and every resume, never image tag inputs and never part of the build context.

(1) `worker_env_file`: an absolute or `~/` path to a file of `KEY=VALUE` lines, passed to `docker run` with `--env-file` (no value ever appears in argv). The sole reader refuses, naming the setting and the reason, and the launch does not start: a missing path, not a regular file, a path inside the repository or inside any task worktree; a line Docker's env-file format would mangle (an `export ` prefix or a quoted value), naming the line number and never the value; and a reserved variable name. The reserved names are ANTHROPIC_*, CLAUDE_*, HOME, PATH, NODE_PATH and every name the launcher's own `docker run` arguments set (MAESTRO_*, GIT_*, CI, npm_config_* and the rest), derived from the function that builds those arguments rather than hand-listed, so a new launcher variable is reserved automatically. Assumed, unverified: which of `--env-file` and `-e` wins for the same name; refusing reserved names makes the answer irrelevant. Values are never read beyond what validation needs, never printed and never logged.

(2) A credentials folder, so short-lived credentials (AWS STS lasts about an hour, a full ticket can run longer) refreshed on the host reach a running worker without a restart: an absolute or `~/` path to a directory, plus an optional map of variable names to file names inside it (for example `AWS_SHARED_CREDENTIALS_FILE` -> `credentials`). Choose the exact key names and shape and record them in the config-model skill. The folder goes through the same refusals as the env file (must exist, must be a directory, outside the repository and every task worktree), and the mapped variable names go through the same reserved-name check; a name set by both the env file and the folder map is refused. It is mounted read-only, as a whole directory (a single-file bind mount goes stale once the host replaces the file by rename, as the existing read-only mount comment in the worker runtime explains), at one fixed container path outside the worker's `~/.claude`. The image's managed settings gain Read and Edit deny rules for that container path, so the agent's file tools cannot open it (this changes the managed-settings tag input, so images rebuild once); the secret-guard hook should refuse shell commands naming it the same way it refuses the existing secret files, if that fits its current rules.

The /maestro page shows and edits both settings in the Docker worker section, through the config model, IPC and validation the page already uses for the other worker settings. Docs: the Docker-worker user docs ("Secrets in a worker") explain both settings, the exact `aws configure export-credentials --format env-no-export` command for the env file, how to refresh the folder on the host, and the limits: the variables are visible to every subagent in the container (any command such as `env` can print them), they may appear in kept transcripts, so use only temporary, least-privilege credentials; the maestro-architecture and config-model skills are updated, and the passage that says a Docker worker carries no credential from the host (written by task 283) is replaced by this opt-in rule. Includes code in the core worker runtime and the hand-written launcher, the config model and the /maestro page, tests, docs, regenerated plugin libs, refreshed .claude/scripts mirrors (or the host `! pnpm refresh:runtime` hand-off from a sandbox), the parity test and a patch bump of the maestro plugin version. Project-side setup in acces-portail-email or bxl-racinette is out of scope (a hand-off named in the done report).

## Acceptance criteria

- [ ] With worker_env_file set to a valid file, the variables are present in the container and the docker run argv carries no value (tests)
- [ ] worker_env_file and the credentials folder are re-read on resume: a changed file or folder setting takes effect at the next resume without an image rebuild (tests)
- [ ] A missing path, a non-regular file (or non-directory for the folder), and a path inside the repository or a task worktree are each refused with a message naming the setting; the launch does not start (tests)
- [ ] An `export ` line or a quoted value in the env file is refused naming the line number, and no value appears in any output or log (tests that grep the output for a sentinel value)
- [ ] A reserved name (ANTHROPIC_*, CLAUDE_*, HOME, PATH, NODE_PATH, and a name taken from the launcher's own docker run arguments) is refused in the env file and in the folder map, and a name set by both is refused; the reserved list is derived from the launcher's argument builder (tests)
- [ ] The credentials folder is mounted read-only as a directory at a fixed container path outside ~/.claude, and the mapped variables point into it (tests on the run arguments)
- [ ] A file replaced by rename on the host is seen by a running container through the folder mount (test or recorded live check)
- [ ] The image's managed settings deny Read and Edit on the folder's container path, and the image tag changes once because of it (tests)
- [ ] With neither setting present, the docker run arguments and the image tag are unchanged (tests)
- [ ] The /maestro page shows and saves both settings through the existing config model and IPC (tests)
- [ ] Docs updated: the Docker-worker user docs, maestro-architecture and the config-model skill; the earlier 'no credential is carried' passage is replaced by the opt-in rule and its limits
- [ ] Live checks owed to the user, listed in the done report: `aws sts get-caller-identity` from a Docker worker using each route, and a host refresh of the folder reaching a running worker
- [ ] Plugin patch version bumped, libs regenerated, .claude/scripts mirrors refreshed, parity test green, full `just verify` green

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (workerRunArgs, workerMounts, managed settings / SECRET_FILE_PATTERNS, new settings readers) and apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts
- plugins/maestro/scripts/maestro-worker-runtime.cjs (hand-written launcher) and its .claude/scripts mirror
- plugins/maestro/scripts/maestro-secret-guard.js (if the folder path is added) and its mirror
- apps/maestro/src/core/config.ts, apps/maestro/src/core/types.ts, apps/maestro/src/main/ipc.ts, apps/maestro/src/shared/ipc.ts, apps/maestro/src/renderer/src/routes/maestro.tsx (worker settings section)
- apps/maestro/test/core worker-runtime and config tests
- plugins/maestro/skills/maestro-install/references/herdr.md, .claude/skills/maestro-architecture, apps/maestro/.claude/skills/maestro-config-model/SKILL.md
- plugins/maestro/.claude-plugin/plugin.json (version); generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- Merge order: open tasks 279 (config model, /maestro page), 283 (containerSettingsOverride, run args, the 'no credential is carried' wording) and 256 (workerMounts) merge before this task; this task rebases onto them. Parallel OK with them; whoever merges later rebases, runs pnpm refresh:runtime and takes the next patch version
- Within the worker-services epic: merge order this task, then the Dockerfile-fragment task, then the services task (all touch worker-runtime.ts, the launcher, the config model and page, plugin.json, libs and mirrors)

## Blocked by

None — can start immediately
