# Worker settings

The `maestro.json` fields that decide how epic worker sessions launch. All optional. Unless a row says
otherwise, a field is written only by its slice (IPC pair `data:<slice>` / `project:<slice>:set`, a card
on `/maestro`), and the default, blank or empty value is stored by deleting the key. Readers are in
`src/core/worker-runtime.ts` unless named. What the launcher does with them: `workers-and-landing`
(repo root `.claude/skills`).

**`true`-only fields** (`manager_approval`, `approvals_in_manager`, `worker_code_mode`): absent or any
other value means off. Each worker **records** the value at launch, so a change affects only workers
started afterwards.

| Field | Slice | Meaning |
| --- | --- | --- |
| `worker_model?` | `worker-model` | Alias or full model id, trimmed. Reader `resolveWorkerModel` (`config.ts`); `launchCommandFor` (`epics.ts`) turns it into `--model '<value>'` in `maestro-epic.cjs ready`. |
| `worker_runtime?` | `worker-runtime` | `"docker"`, or host for anything else (`175`). Docker makes `ready` print `node .claude/scripts/maestro-worker-runtime.cjs run …` in place of `claude -n …`. Reader `resolveWorkerRuntime`. |
| `manager_approval?` | `worker-runtime` | `177`. Docker only (saving Host removes it): the epic's manager approves a containerized worker's human-review, commit and merge stops from approval records. Host workers always ask the user. Reader `resolveManagerApproval` (`manager-approval.ts`). |
| `approvals_in_manager?` | `worker-runtime` | `194`. Host and docker: routes those same stops to the epic's manager session when a manager is live; the user answers there and only a signed record of that answer settles the stop. A save that omits it keeps the stored value. Host protection is permission-level, not isolation. Reader `resolveApprovalsInManager` (`manager-approval.ts`). |
| `worker_code_mode?` | `worker-runtime` | `187`. Docker only (saving Host removes it; omitted keeps the stored value). Sets `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1` in the container; guardrails and approval gates are unchanged (the gates match `REPL`). Needs a full model id: `resolveCodeModeModel` resolves an alias, anything else refuses the launch before docker is touched. A resume keeps the recorded value. Reader `resolveWorkerCodeMode`. |
| `worker_image?` | `worker-image` | Extra tools in the project's worker image; see below. |
| `worker_env_file?`, `worker_credentials?` | `worker-secrets` | Secrets for the agent run container; see below. |
| `worker_skip_plugins?` | `worker-skip-plugins` | `279`. Plugin ids (`name@marketplace`) the image leaves out. `@builtin` ids are always left out; an id no settings file enables is ignored. Not an image input by itself: the tag changes only when the carried set changes. `parseWorkerSkipPlugins` refuses a non-list, a malformed id and `maestro@<any>`. |
| `worker_services?` | `worker-services` | `287`. Compose service names started per worker by `worker-services.ts` at each launch and resume; never an image input. `parseWorkerServices` (`worker-services-config.ts`) checks only the name form (letters, digits, `_ . -`, starting with a letter or digit), and main re-runs it before saving; whether a name is a real service is checked at launch against the compose file. |

## `worker_image`

`{ apt?: string[]; rust?: string; node?: string[]; dockerfile?: string }` (`262`, `273`, `286`). Every part
is an image input, so a change makes the launcher report a rebuild.

- `apt`: plain Debian package names. `rust`: an exact version, installed with rustup.
- `node`: extra majors (`["20"]`; 2 or 3 digits, no leading zero, never the default 22; `null` reads as
  absent), reached as `/opt/node/<major>/bin/node`. The default node stays first on PATH.
- `dockerfile`: repo-relative path to a committed fragment of RUN, ENV, ARG and `COPY --from=<image>` lines,
  read from the **main checkout** at build and launch (`readDockerfileFragment`; missing or refused throws,
  naming the path). Its bytes are a tag input as `path sha256:<16 hex>`. Checks and placement:
  `maestro-architecture`'s hooks sub-concept.

The page edits only `apt` and `rust`. Its save keeps `node` and `dockerfile` as the file holds them, and
refuses when a stored one is invalid, naming the key and `.claude/maestro.json`. `parseWorkerImage` is the
sole reader and validator: main re-validates with it on write, and a stored invalid value reads back empty
with `invalid`.

## `worker_env_file` and `worker_credentials`

`285`. Read at every launch and resume, never an image input. Sole reader `checkWorkerSecrets`, run by the
launcher before docker; a refusal names the setting and the launch does not start.

- `worker_env_file`: an absolute or `~/` path to a `KEY=VALUE` file, passed as `docker run --env-file <path>`.
  No value reaches argv, a log or the page.
- `worker_credentials`: `{ dir, env? }`. `dir` (absolute or `~/`) is mounted read-only as a whole folder at
  `/run/maestro-credentials`, with `MAESTRO_CREDENTIALS_DIR` set to that path. Each `env` entry maps a
  variable name to a file inside `dir` (`AWS_SHARED_CREDENTIALS_FILE` -> `credentials`); the variable is set
  to `/run/maestro-credentials/<file>`. File names: letters, digits, `_ . @ + -` and `/`, no `..`.

Refused for both: a relative path, a missing path or wrong file type, a path inside the repository or any
task worktree. Refused in the env file: an `export ` line or quoted value (reported by line number), and a
reserved name (`ANTHROPIC_*`, `CLAUDE_*`, `HOME`, `PATH`, `NODE_PATH` and every launcher-set name, from
`launcherEnvNames()`). A name set by both the env file and `env` is refused.
