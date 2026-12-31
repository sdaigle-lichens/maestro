# Setting up herdr for Maestro epics

herdr is optional. Maestro works without it; with it, `/maestro-manager` can start an epic's worker
sessions for you.

## What herdr is and why Maestro uses it

[herdr](https://herdr.dev) is a terminal runtime for coding agents. It runs several agent sessions
side by side in tabs and panes inside your terminal, keeps them running when you detach, and shows
in a sidebar which sessions are working, **blocked** (waiting for you), done or idle.

An epic runs several `/maestro` sessions at once, one per task. Without herdr you open each one by
hand. With herdr, the `maestro-manager` session opens one herdr tab per ready task (up to 5 at a
time), named after the worker session, and starts `claude -n <name> '/maestro <task.md>'` in it. You
then watch herdr's sidebar for the sessions that need you.

The manager never approves anything for a worker. Each worker's permission prompts and human-review
stops stay in that worker's own pane, and you answer them there.

## 1. Install herdr

These commands change things outside this project (a binary on your PATH), so **run them yourself**
by typing them at the Claude prompt with a leading `!`, or in your own terminal. Claude does not run
them for you.

Pick one:

```bash
! curl -fsSL https://herdr.dev/install.sh | sh     # macOS or Linux
! brew install herdr                               # Homebrew
```

Other options (Nix, a release binary, Windows beta) are on <https://herdr.dev/docs/install/>.
Check it worked with `! herdr --version`.

## 2. Install herdr's Claude Code integration

```bash
! herdr integration install claude
```

This also changes files outside the project (your Claude Code hook settings), so run it yourself
with `!` too. It makes Claude Code report its state to herdr directly. herdr can also detect Claude
Code from its screen without it, but less reliably.

## 3. Let the sandbox reach herdr's socket

The manager drives herdr through its CLI (`herdr tab create`, `herdr pane run`, and
`herdr pane close` for a Docker worker whose task is merged), which talks to the herdr server over a
Unix socket at `~/.config/herdr/herdr.sock`. If Claude Code's Bash sandbox is on, it blocks that
socket, and the manager falls back to printing the commands for you to run.

**Letting the sandbox reach this socket is a full sandbox escape.** `herdr pane run` runs any command
it is given outside the sandbox, so once the socket is reachable, any sandboxed command can run
anything unsandboxed: the sandbox no longer protects anything. Leave it blocked unless you accept that.

The simplest way is the allow-list script's opt-in, which `/maestro-install` and `/maestro-update`
offer when herdr is in use (`HERDR_ENV=1`, its socket exists, or a herdr entry is already in your
sandbox settings) or its binary is found: it writes the entries below into this project's
`.claude/settings.local.json`, with absolute paths, and `--remove --herdr` takes them out again.
See [`sandbox.md`](sandbox.md#the-herdr-opt-in---herdr-a-sandbox-escape):

```bash
! node <plugin root>/scripts/maestro-sandbox-allow.cjs <project> --apply --herdr
```

To do it by hand instead, add the socket to your **user** settings (`~/.claude/settings.json`), not
the project's, because the path is in your home directory. Edit the file yourself:

```json
{
  "sandbox": {
    "network": {
      "allowUnixSockets": ["~/.config/herdr/herdr.sock"]
    }
  }
}
```

If `sandbox.network.allowAllUnixSockets` is already `true` in your settings, you don't need this
`allowUnixSockets` entry. Claude Code honours `allowUnixSockets` on macOS only; on Linux its
seccomp filter blocks every Unix socket unless `allowAllUnixSockets` is `true` (or the filter is
not installed).

On Linux, if your sandbox also hides your home directory, add two more entries:

- **The herdr binary itself**, to `sandbox.filesystem.allowRead`. Without it, `command -v herdr`
  finds nothing inside the sandbox and the manager falls back. A failed `command -v herdr` there
  does not mean herdr is not installed: when you are running inside herdr (`HERDR_ENV=1`),
  `/maestro-update` says *"herdr is running, but this project's sandbox can't see it"* and gives the
  `--herdr` command instead of install steps. Add just the binary, not the whole
  directory it is in, for example `"allowRead": ["~/.local/bin/herdr"]` (use the path that
  `! command -v herdr` prints).
- **The socket**, to `sandbox.filesystem.allowWrite`: `"allowWrite": ["~/.config/herdr/herdr.sock"]`.
  Connecting to a socket needs write access to it.

```json
{
  "sandbox": {
    "filesystem": {
      "allowRead": ["~/.local/bin/herdr"],
      "allowWrite": ["~/.config/herdr/herdr.sock"]
    }
  }
}
```

Settings lists merge across files, so these add to any entries you already have.

To check the manager will see the server, `herdr status server` must print `status: running`. It
exits 0 even when the server is down, so read the output rather than the exit code.

## 4. Use it

1. Start herdr by running `herdr` in your terminal.
2. Start Claude Code in a herdr pane.
3. Run `/maestro-manager` from that Claude session.

The manager must run **inside** herdr. herdr sets `HERDR_ENV=1` in each pane it manages, and the
manager checks for it, because herdr's own guidance says never to control a herdr session from
outside herdr. When you run `/maestro-manager` in a Claude session started anywhere else, the manager
doesn't spawn anything, even if the herdr server is running. It prints the launch commands instead.

When an epic has ready tasks, the manager offers to spawn them. Each worker gets its own tab in the
manager's workspace (`herdr tab create --workspace "$HERDR_WORKSPACE_ID"`), labelled with the
worker's session name. To skip herdr for one epic, tell the manager so: it prints the
`claude -n ...` commands for you to run instead.

## 5. Optional: run the workers in Docker

By default each worker is a `claude` session on your machine. Such a host worker is **not isolated**:
it can write the main checkout's branches and, depending on your settings, its source files
([what it can write](sandbox.md#a-host-worker-is-not-isolated-from-the-main-checkout)). Use it only for
tasks you trust with the main checkout, and Docker workers when isolation matters.

To run the workers in a per-project Docker container instead (no login, no first-run screens, no
sandbox or personal-guardrail prompts; only the worker's real review stops remain), set it up once:

1. Build the project's image: `node .claude/scripts/maestro-worker-runtime.cjs image`. The image
   pins each plugin the project enables to the version installed on this machine, installs the
   packages their hooks need (ts-morph, when a hook names it) and Claude Code at your version, and gives
   the container user your uid so files it writes stay yours. Running it again with nothing changed
   reuses the image; a plugin version bump builds a new one. Nothing secret goes into it. Plugins the
   container's Claude Code ships itself (ids ending in `@builtin`) are left out, and so are the plugins
   listed in `worker_skip_plugins` (see "Plugins left out of the image" below).
2. Create the worker token. Run `claude setup-token` yourself, then save what it prints:

   ```bash
   mkdir -p ~/.config/maestro
   # put the token in this file, then:
   chmod 600 ~/.config/maestro/worker-token
   ```

   The token is inference-only (no Remote Control), which is fine for workers. Remote Control stays
   on the manager only. The launcher stops with a setup message when the file is missing.
3. Set `"worker_runtime": "docker"` in `.claude/maestro.json` (`"host"` is the default).

From then on `maestro-epic.cjs ready` prints the container launch command and the manager spawns
workers exactly as above. The repo is mounted **read-only** at its real path, except:

- the shared `.claude/` folders `maestro-tasks`, `epics`, `channels`, `maestro_sessions`,
  `maestro-metrics` and `logs`;
- `.git/objects`, `.git/refs`, `.git/logs` and the worker's own entry in `.git/worktrees` (plus
  `.git/lfs` and `.git/rr-cache` when present), which commits on a task branch need.

So a worker cannot write the main checkout's source files, index or HEAD. Branches are protected less
strictly, because `.git/refs` holds every branch:

- A git hook refuses a git command that moves any branch but the worker's own (the launcher says when it
  could not install that hook). It does not stop a process that writes a ref file directly or turns git
  hooks off, so other branches' ref files stay writable.
- `packed-refs` is read-only. So is the default branch's ref file, when `origin/HEAD` names that branch
  and the file exists at launch; otherwise only the hook protects it.

`.claude/settings.local.json` is mounted with its `hooks` removed. Each task's worktree
(`<repo>-task-N`) is mounted writable at its own path so it exists on the host too, and starts from the
default branch's commit on the host at launch. A worker never merges: `merge` and `switch-back` refuse in the
container and print the command for the host, which the manager or the user runs. The herdr socket is
never mounted: pane input stays the only way the manager reaches a worker.

### A project's own tools in the image (`worker_image.dockerfile`)

For tools that are not Debian packages (terraform, the AWS CLI v2, a pinned release binary), point
`worker_image.dockerfile` at a committed file of Dockerfile instructions in `.claude/maestro.json`:

```json
"worker_image": { "dockerfile": "docker/worker.Dockerfile" }
```

- The path is repo-relative and is read from the main checkout at each image build and launch. A missing
  or unreadable file stops the build and names the path.
- The fragment runs after the image's test-browser layer and before maestro creates the worker user, so the
  user, managed settings, plugin copies and final `USER` still come after it.
- Allowed: `RUN`, `ENV`, `ARG` and `COPY --from=<image>` (for example, copy a pinned binary out of its official
  image). Refused, each message naming the setting, the file and the line: any other instruction (`FROM`,
  `USER`, `ENTRYPOINT`, `CMD`, `WORKDIR`, `SHELL`, `ONBUILD`, `ADD`), `COPY` without `--from`, heredocs (`<<EOF`),
  `ENV` of `HOME`, `NODE_PATH`, `CLAUDE_*`, `ANTHROPIC_*`, `npm_config_*`, `pnpm_config_*` or `COREPACK_*`, and `PATH`
  unless the value only prepends (`PATH=/opt/tool/bin:${PATH}`).
- Lines ending in `\` are joined before they are checked. Some valid-looking lines are refused on purpose:
  a quoted `$PATH`, whitespace other than space or tab, a lone carriage return, a quoted or backslashed `COPY`
  flag, and an upper- or mixed-case `--from`.
- The fragment's bytes are part of the image tag. Editing it reports a rebuild; saving it unchanged does not.
- **Pin your versions.** A fragment that downloads "latest" does not change the tag, so an existing image keeps
  the old tool until something else changes.
- The `/maestro` page shows the path read-only. Saving apt or rust keeps it.

A custom base image is not offered: every layer assumes Debian trixie, apt, node 22 at `/usr/local` and a root
build user, and a base is identified only by its name, so a republished team image would never rebuild workers.

### Plugins left out of the image (`worker_skip_plugins`)

Some plugins you enable are only useful in your own session on the host: UI mods, themes, tools the
workers never use. List them in `.claude/maestro.json` so the worker image leaves them out:

```json
"worker_skip_plugins": ["my-theme@my-marketplace"]
```

- A listed plugin is not copied into the image and not enabled in its user settings. The launcher never
  refuses because of it, even when it has no install on this machine.
- Each entry is a plugin id written as `name@marketplace`. A value that is not a list, or an entry in
  another form, is refused with a message naming `worker_skip_plugins`.
- The maestro plugin (`maestro@<any marketplace>`) cannot be listed: the workers need it.
- An id that no settings file enables is accepted and changes nothing.
- Plugins whose id ends in `@builtin` are always left out. They do not need an entry.
- The image tag changes only when the list changes which plugins the image carries. Then the launcher
  asks for a rebuild (step 1).
- You can also edit the list on the `/maestro` page of the desktop app.

**Known gap:** the project's own `.claude/settings.json` is mounted into the container as it is. If it
enables a skipped plugin, the setting is still there inside the container, even though the plugin is not.

### Secrets in a worker

A worker container sees the whole repository, so a project's `.env` is readable from inside it. Keep
only **temporary, least-privilege** credentials there: keys that expire soon and can do only what the
workers need. The protection below stops accidental reads and keys in logs. It does not stop a
determined or prompt-injected agent, and **prompt injection remains a known risk** this does not cover.

The worker image carries managed settings that deny `Read` and `Edit` on `.env*` (the `.example`,
`.sample`, `.template` and `.dist` copies stay readable), `.credentials.json`, `*.pem`, `id_rsa*` and
`.npmrc`. A PreToolUse hook, `maestro-secret-guard.js`, runs only in a container: it refuses a file tool
aimed at one of those files, and a Bash, Monitor or REPL command that names one. The refusal tells the
agent to ask you for the variable **names**, never the values, or to read the `.env.example`.

Tools that load `.env` themselves (test runners, dotenv, the AWS SDK) keep working, because the worker
never opens the file, as long as the command does not name it.

Limits, stated plainly:

- A loader argument or variable assignment that names the file (`node --env-file=.env`,
  `DOTENV_CONFIG_PATH=.env`) is refused on purpose, so it fails closed.
- A command that only mentions a secret name in text, such as a commit message or `git grep`, is refused too.
- A file name built at run time, or a glob such as `cat .env*`, is not caught.
- `.envrc` is not covered.
- The hook does not cover Grep. The `Read` rules are meant to cover Grep and Glob on a best-effort basis
  (see Claude Code's permissions docs, "What Read and Edit rules cover"). This is not tested in a live worker.

The rules live in the image. The image tag changes with the plugin version and with the managed settings, so
after you update the plugin, run step 1 again to build the new image. If your launcher still reuses an old
image, force a rebuild: `docker image rm <tag>`, then run step 1 again.

### Temporary credentials from the host (opt-in)

A worker gets nothing from your host unless you set one of these two keys in `.claude/maestro.json`.
Both are read at every launch and every resume, so a change takes effect at the next resume with no
image rebuild.

| Key | Shape | What the worker gets |
| --- | --- | --- |
| `worker_env_file` | a path, absolute or `~/` | each `KEY=VALUE` line of that file as an environment variable (passed as `docker run --env-file`, so no value appears in a command line) |
| `worker_credentials` | `{ "dir": "<folder>", "env": { "NAME": "<file>" } }` | the whole folder, read-only, at `/run/maestro-credentials`; each `NAME` is set to `/run/maestro-credentials/<file>` |

`env` is optional. The folder and the env file must each sit outside the repository and every task
worktree, and a name must not be set by both keys.

**Env file for AWS.** Write the short-lived credentials on the host, then point the key at the file:

```bash
aws configure export-credentials --format env-no-export > <file>
```

**Folder for files that must be refreshed.** Short-lived credentials can expire during a long
ticket. Put the file in the folder, and refresh it by writing the new version beside the old one and
then renaming it over the old name. The mount is of the whole folder, so the running worker sees the
new file without a restart:

```json
"worker_credentials": { "dir": "~/.config/maestro/creds", "env": { "AWS_SHARED_CREDENTIALS_FILE": "credentials" } }
```

Inside the worker, use the variable and let the tool read the file. The secret guard refuses any
command that names the folder path or `MAESTRO_CREDENTIALS_DIR`, so do not `cat` or copy the file
by its path. Then run `aws sts get-caller-identity` as usual.

A refused key stops the launch and says which setting failed and why (a missing path, a path inside
the repository, a reserved variable name, or an env-file line in an unsupported form such as
`export ` or a quoted value, reported by line number). The message never shows a value.

Reserved names, which a key may not set: `ANTHROPIC_*`, `CLAUDE_*`, `HOME`, `PATH`, `NODE_PATH`, and
the names the launcher sets itself (`MAESTRO_*`, `GIT_*`, `npm_*`, `pnpm_*`, `CI`).

**Limits:**

- Every subagent in the container sees these variables, and a command such as `env` prints them.
- They may appear in kept conversation transcripts.
- So use only temporary credentials with the least privilege the worker needs.

### Compose services for a worker

A Docker worker can reach the services your project runs with Docker Compose, such as a database or a
mail catcher. List their names in `.claude/maestro.json`, or on the `/maestro` page (the Worker services
card):

```json
"worker_services": ["postgres", "mailpit"]
```

Each name must be a service in the project's compose file. At each launch and each resume, Maestro starts
those services and the ones they depend on as a compose project of their own for that worker, so each
worker has its own data. The worker reaches them by service name.

You need:

- Docker Compose 2.24 or later (`docker compose version`).
- A compose file (`compose.yaml`, `compose.yml`, `docker-compose.yaml` or `docker-compose.yml`) in the
  main checkout.

**The main checkout rule.** The compose file and `worker_services` are always read from the main
checkout, never from a worker's branch. So a branch that changes the service setup is tested against
main's version until it lands. To test such a change before it lands, test it on the host.

Maestro refuses the launch, and names the setting, when:

- a name is not a service of the compose file;
- a service sets `container_name`, or a service a listed one depends on does, since it would run once per worker;
- a listed service sets `network_mode`, since the worker's network cannot reach it;
- there is no compose file, or Compose is older than 2.24;
- a service does not become healthy within 180 seconds.

If a failure happens after the services have started, Maestro stops them again and keeps their data.

**Running the services from a justfile.** Maestro sets `MAESTRO_WORKER_SERVICES` in the worker to the
listed names, separated by commas. A recipe can check that variable: when it is set, skip the recipe's own
`docker compose up` and reach the service by its name. When it is unset, the recipe starts its services
as before. Changing a project's recipes is up to that project.

For example, a project whose tests need PostgreSQL could use this `test` recipe. It is illustrative: adapt
the service name, the credentials and the test command to your project.

```just
# Illustrative: a project whose tests need PostgreSQL (the acces-portail-email pattern).
test:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ -z "${MAESTRO_WORKER_SERVICES:-}" ]; then
        docker compose up -d --wait postgres
        export DATABASE_URL="postgres://app:app@localhost:5432/app"
    else
        # Maestro already started the service for this worker; reach it by its service name.
        export DATABASE_URL="postgres://app:app@postgres:5432/app"
    fi
    pnpm test
```

**When the services run:**

| Moment | What happens to the services |
| --- | --- |
| Worker launch or resume | Started, or started again with their earlier data. |
| Worker exits normally | Stopped. Containers and volumes are kept, so a resume finds its data. |
| `finish-worker` | Containers, volumes and networks removed, even when the task's worktree is kept. |
| `prune` | Removes the services of a worker that is no longer recorded, stopping them first if they run. A recorded worker, or one whose container still runs, is kept. |

A closed herdr pane or a killed launcher skips the normal stop. So `finish-worker` and `prune` are the
clean-ups that always happen: until one of them runs, the services can keep running.

After a merge, the manager closes the worker's herdr tab with `close-worker`, then runs `finish-worker`,
which removes the services. `close-worker` must come first, because `finish-worker` forgets the tab.

## If herdr is missing, unreachable or not around the manager

Nothing fails. This covers herdr not being installed, the server not running, the sandbox blocking
the socket, and the manager running outside herdr. In each case the manager prints the exact command
for each ready task, for example:

```bash
claude -n 'billing-007' '/maestro .claude/maestro-tasks/007-add-invoices.md'
```

Run each one in its own terminal, from the project's root.
