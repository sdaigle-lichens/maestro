# Running Maestro under Claude Code's sandbox

Claude Code's Bash sandbox always refuses writes to `.claude/settings*.json`, `.claude/skills/`,
`.claude/hooks/` and most of `~/.claude`, even when `allowWrite` names them. A few Maestro commands
have to write there, or outside the project, so under the sandbox they fail with `EPERM` / `EROFS`
/ "Operation not permitted". Two ways through:

- **Run the failed command yourself** with `!` in front of it. It works every time, but you have to
  do it every time.
- **Let those exact commands run outside the sandbox** with `maestro-sandbox-allow.cjs`. It adds
  narrow `sandbox.excludedCommands` entries to this project's `.claude/settings.local.json`, so the
  commands work without a `!` from then on.

## What the script allows

Every entry runs the **installed plugin's own copy** of a script (under `~/.claude/plugins/`, or
`$CLAUDE_CONFIG_DIR/plugins/`) by its absolute path, pinned to your main checkout with `--project <main>`
(the renderer and the installer take the main checkout as their first argument instead). Never a
`node .claude/scripts/...` path: a relative path runs whatever file sits at it in the caller's folder,
and a sandboxed session can plant one there.

| Command (`node <installed plugin>/scripts/` + this) | Why it needs to leave the sandbox |
| --- | --- |
| `maestro-render-orchestrator.cjs <main>` | rewrites the handoff table in `.claude/skills/maestro/SKILL.md` |
| `maestro-task-status.cjs --project <main> worktree *` | creates a task worktree beside the project (`<repo>-task-N`) |
| `maestro-task-status.cjs --project <main> worker-worktree *` | prepares a host worker's task worktree, so the manager need not hand `git worktree add` to you (`.git/worktrees` is read-only under the sandbox) |
| `maestro-task-status.cjs --project <main> freeform-check *` | same, for a freeform run while another session is live |
| `maestro-task-status.cjs --project <main> docker-merge *` | a Docker worker's merge (git only) moves the default branch |
| `maestro-agent-forks.cjs --project <main> update *` | `/maestro-update`: rewrites a forked agent's body in `.claude/agents` once you chose `update` |
| `maestro-epic.cjs --project <main> approve *` and `… approval-escalate *` | the epic manager writes approval records under `~/.config/maestro/approvals`, which the install's deny rules keep sandboxed commands from writing |
| `maestro-epic.cjs --project <main> approval-check *` | a worker reads those records and the public key, which the sandbox may hide |
| `maestro-epic.cjs --project <main> finish-worker *` | removes a merged worker's task worktree and deletes its branch (git only, `git branch -d`, no teardown), since `.git/worktrees` is read-only under the sandbox. A host worker must be recorded as finished in its epic: a session can write that record, so it guards against mistakes only, while git still refuses an unmerged branch or a worktree with changes |
| `maestro-worker-runtime.cjs --project <main> image` | the epic manager builds the Docker worker image (Docker's socket and build cache are outside the sandbox). Exact, no arguments; it refuses when `maestro.json`'s image keys or the Dockerfile fragment differ from what is committed on the default branch |
| `maestro-worker-runtime.cjs --project <main> prune` | the epic manager removes this project's superseded worker images and stopped worker containers. Exact (`--dry-run` and `--json` are accepted when run by hand, but the exclusion matches only the bare form) |
| `maestro-install.js <main> *` | `/maestro-install` and `/maestro-update`: writes the hooks into `.claude/settings.json` (or removes them there when the protected plugin delivers them) and the orchestrator skill |

**The merge, the rebase and the switch back are never excluded.** They change the main checkout's
branches, so they run on the host: Maestro hands each one to you as a `!` line naming the installed
plugin's copy (`! node <installed plugin>/scripts/maestro-task-status.cjs --project <main> merge <task>`,
and the same for `rebase` and `switch-back`). `node .claude/scripts/maestro-task-status.cjs excluded
<merge|rebase|switch-back>` prints the exact line. That `!` merge runs pinned, so a `verify_command`,
`landing.regenerate` or teardown command is refused (the merge reports it and aborts or fails cleanly) when its git
words hold `$VAR` or a glob, or it uses `-c`, a `GIT_*` setting or a git command that is not built in (an alias,
`git lfs`, `submodule`, `help`, ...): move that git step into a script the command runs.

**No protected copy, no exclusion.** When the installed plugin cannot be found, or a folder a sandboxed
session can write holds it or lies inside it, the script adds no exclusion at all and names the `!`
commands to run instead. A pinned run checks that its `--project` folder is a real main checkout, runs git
only in that checkout and the worktrees its own git folder registers, and turns git hooks, fsmonitor and
every configured filter, merge and diff driver off. Git that a project script runs (a verify, regenerate or
teardown script) gets that pinning only through the environment it inherits: its git words are not checked
one by one, and the script can unset or change that environment. The pinned `merge-plan` computes its merge
preview in a scratch folder no sandboxed session can write (macOS's per-user temp or cache folder, or
`XDG_RUNTIME_DIR`, then `/run/user/<uid>`, on Linux), never in `$TMPDIR`; when there is none, it reports the
blocker "the merge preview is not run" (and `merges=unknown`) instead.

An entry with no `*` matches only that exact text. A trailing ` *` allows any arguments to that
one subcommand, and nothing else. Every command in a chained call (`&&`, `;`) has to match an
entry on its own, and a call with `cd`, a redirect or `$(...)` stays sandboxed as a whole. Excluded
commands still go through the normal permission prompts.

**Older entries.** `--apply` replaces the relative `node .claude/scripts/...` entries an older Maestro
wrote (`merge *` included) and an older plugin version's entries with the current ones; `--remove` and
`/maestro-uninstall` take every form out. Task worktrees whose own `settings.local.json` still holds a
relative entry are listed (`staleWorktrees`) until their prepare runs again. An entry you wrote yourself
is never changed.

For `worker-worktree *`:

- `git worktree add` still runs the main checkout's own hooks. That is out of scope.
- Prepare never runs a dependency install. Installs stay a separate, sandboxed step.
- A link in the worktree that prepare did not place itself is reported NOT ready and named.
- The git folders come from the main checkout, never from the worktree's `.git`. A `.git` re-pointed elsewhere
  is refused, with the `git worktree repair` hint.

It also adds two guards on the project's own scripts, which the hooks still run:

- `sandbox.filesystem.denyWrite` on the project's `.claude/scripts/`.
- `permissions.deny` `Edit(/.claude/scripts/**)`, the same guard for Claude's Edit and Write tools,
  which the sandbox does not cover.

`/maestro-install` and `/maestro-update` still refresh those scripts: they run excluded, outside
the sandbox. If you copy files into `.claude/scripts/` by hand, run the copy with `!`.

**Every entry carries the plugin version in its path.** After each maestro plugin update,
`/maestro-update` notices that they no longer match and asks you to re-run `--apply`, which
replaces the old entries.

**Worker branch commit (`218`).** The worker grant written by `worker-worktree` (not by this
script) adds `node <installed plugin>/scripts/maestro-advance-branch.cjs --task NNN --worktree <worktree>`,
all paths absolute, to that worktree's own `settings.local.json` `sandbox.excludedCommands`. The
helper runs from the installed plugin under `~/.claude/plugins/` (or `$CLAUDE_CONFIG_DIR/plugins/`), never from the worktree or the
project: a worker that can write a folder can rename any folder inside it and plant a file at the
path an exclusion names, so a script in the project, even behind a `denyWrite`, is not safe to
exclude. The entry is written only when no folder the worker can write (its working folder, the temp
folders, any `allowWrite` or `additionalDirectories` entry in the user, project, local or managed
settings including `managed-settings.d/*.json`, the worktrees' parent) holds that file; otherwise the
output says `advance-branch NOT granted`. Only settings files are read: a worker started by hand
with `--add-dir`, or given `/add-dir` mid-session, is not detected. The task number and worktree are in the
command text itself, so the helper takes nothing from the worker. The path names the plugin version:
after a plugin update, run `worker-worktree` again. A Linux worker needs the entry
because its sandbox cannot update the task branch's ref: a plain commit fails, for example with
`couldn't set 'refs/heads/task-NNN'` or `Read-only file system` on `refs/heads/task-NNN.lock`. Without
the entry it cannot move its task branch after a detached commit. A command with an environment prefix (`NODE_OPTIONS=… node …`)
does not match it.

This grant lets the worker commit. It is not a boundary: see the next section.

## A host worker is not isolated from the main checkout

A host worker (`worker_runtime` `"host"`, the default) works in its own git worktree, but the sandbox
does not keep it there. **Use a host worker only for a task you trust with the main checkout. Use a
Docker worker (`"worker_runtime": "docker"`) when isolation matters.**

What a host worker's session can write, as observed on Linux with the Claude Code version of
2026-12-11 (macOS was not tested, and a later version may differ):

- **The main checkout's branches and almost all of its `.git`.** Claude Code itself gives a session in
  a linked worktree write access to the whole shared `.git`, with no settings entry asking for it. Only
  `.git/hooks` and `.git/config` stayed read-only.
- **Every folder granted in the main checkout's `.claude/settings.local.json`.** Claude Code merges that
  file into the session, whatever the worktree's own file says. When one of those folders contains the
  main checkout (its parent folder, for example), the main checkout's source files are writable too,
  and so is every other project in that folder.

**Not tested:** whether Claude Code merges that file's `sandbox.excludedCommands` the same way.
`worker-worktree` copies the ones it finds there into the worktree's file when it prepares the worker,
so count on a host worker having them.

The worktree's own `.claude/settings.local.json` holds the commit grant above. Removing entries from it
does not take away what Claude Code and the main checkout's file grant.

Once a worker has claimed its task, Maestro's write guard refuses its Write and Edit calls on the main
checkout outside the shared `.claude/` folders. That catches mistakes, but it is not isolation either: it
does not apply before the claim, and it never reads shell commands.

A Docker worker sees the repository read-only, except its own worktree, the shared `.claude/` records and
the parts of `.git` its commits need. Setup, the exact list and its limits:
[Run the workers in Docker](herdr.md#5-optional-run-the-workers-in-docker).

## The herdr opt-in (`--herdr`), a sandbox escape

The default list never includes herdr. `/maestro-manager` talks to herdr over its socket, and
`herdr pane run` runs any command it is given, so letting the sandbox reach that socket lets **any**
sandboxed command run anything outside the sandbox: turning it on is a full sandbox escape, not a narrow
exception. Only add it if you accept that. Without it, the
manager prints the `claude -n …` commands for you to run.

`--herdr` adds, with absolute paths:

| Entry | Added when | Why |
| --- | --- | --- |
| `sandbox.filesystem.allowWrite`: `$HOME/.config/herdr/herdr.sock` | always | connecting to a Unix socket needs write access to it |
| `sandbox.filesystem.allowRead`: the herdr binary | `command -v herdr` resolves under `$HOME` | the Linux sandbox hides your home directory; the binary only, never its directory |
| `sandbox.network.allowUnixSockets`: the socket | your settings do not already set `sandbox.network.allowAllUnixSockets: true` | Claude Code honours this list on macOS only; on Linux only `allowAllUnixSockets` opens Unix sockets |

The herdr CLI's socket commands read nothing else under `~/.config/herdr`, so nothing more is
added. `/maestro-install` and `/maestro-update` offer the opt-in when herdr is in use (`HERDR_ENV=1`, its socket exists, or a herdr entry is already in your settings) or on your `PATH`,
defaulting to No. `--remove --herdr` takes out only the herdr entries; a plain `--remove` takes out
everything, herdr included, and a plain `--apply` leaves herdr entries alone.

## Reading your user settings (`--user-settings`)

The Linux sandbox hides your home folder, so a sandboxed command cannot read
`~/.claude/settings.json`, `~/.claude/settings.local.json` or the same files under
`CLAUDE_CONFIG_DIR`: each one looks missing, whether it exists or not. Two things depend on them:

- `/maestro-manager`'s host-worker prepare step grants the advance-branch helper only when no
  folder the worker can write holds it, and those folders include what your user settings allow.
  While one of them is hidden it grants nothing, and prints why with both remedies: this opt-in,
  or re-running the prepare command on the host with `!`.
- The dry run's `sandboxEnabled`, `herdr.allowAllUnixSockets` and `herdr.ask` read `null`
  (unknown) instead of `false` when the deciding file is hidden. `hiddenUserSettings` lists the
  hidden files.

`--user-settings` adds each of those files, read-only and by its absolute path, to
`sandbox.filesystem.allowRead`. **Any `env` block in them (API keys, tokens) then becomes readable
to every sandboxed command in this project, host workers included.** Only add it if you accept
that. It is never part of a plain `--apply`. `/maestro-install` and `/maestro-update` offer it,
defaulting to No, when a sandboxed run finds a file hidden; a No is recorded in
`.claude/maestro-sandbox/user-settings-decline.json` and not asked again for the same file set
(`--ask-user-settings` asks again). `--remove --user-settings` takes out only these entries; a plain
`--remove`, and `/maestro-uninstall`, take them out with the rest.

## Reading the claude launcher (`--claude-launcher`)

The manager's `ready` asks whether the Docker worker image is current by running `claude --version`.
When `claude` on your PATH is a launcher under your home folder (such as `~/.local/bin/claude`), the
sandbox hides it and `ready` says the image state is unknown. `--claude-launcher` adds that launcher,
read-only and by its absolute path, to `sandbox.filesystem.allowRead`; never its folder, and nothing
when it is outside your home folder. It is never part of a plain `--apply`. `/maestro-update` offers it,
defaulting to No, only in a project with Docker workers; a No is recorded in
`.claude/maestro-sandbox/claude-launcher-decline.json` (`--ask-claude-launcher` asks again).
`--remove --claude-launcher` takes out only this entry. The dry run's `claudeLauncher.target` and
`targetReadable` say whether the version file the launcher points to is readable too; it gets no entry.

## The workers cache entry (added by the installer)

Separately from this script, `/maestro-install` and `/maestro-update` add to `.claude/settings.local.json`:

- **Two folders, each in BOTH `sandbox.filesystem.allowRead` and `allowWrite`** (the home folder is
  read-denied, and a recursive delete must read the tree): `~/.cache/maestro/workers/<project>-<hash8>`
  (the project folder's name plus a short hash of its path), which holds a project's kept worker
  conversations and, in its `.locks/`, the per-project worker-image lock; and
  `~/.cache/maestro/worker-modules/<project>-<hash8>`, the workers' container-only `node_modules`. They
  let the manager session close a finished worker (`finish-worker` deletes under both) and run a real
  `prune` without a sandbox error. Nothing is written under `~/.config/maestro`; a lock an older running
  plugin left in `~/.config/maestro/locks` does not serialise against the new one during an upgrade:
  accepted. A project not re-installed or updated since lacks the read entries, and the manager then
  gives you one `!` command to run instead.
- **One folder in `sandbox.filesystem.allowRead` only, never `allowWrite`:** `~/.config/maestro/launches`
  (or the folder `MAESTRO_LAUNCHES_DIR` names at install time). It holds the launch records the host
  launcher writes when it starts a worker, which `close-worker` and the merge read to tell a Docker
  worker's task from a host one; with it, the manager closes a merged Docker worker's pane itself. It is
  read-only because a forged launch record could change how a task is merged, and it is never the whole
  `~/.config/maestro`, which holds the approval signing key and the approvals. In a project not updated
  since, `close-worker` refuses with `NOT closed` (the launch record could not be read): run
  `/maestro-update`, then the manager runs it again.

Uninstall removes exactly these entries and nothing you added.

## Running it

The script only writes when you pass `--apply` or `--remove`, and only to
`.claude/settings.local.json`. That file is personal and never committed, which is right here:
the plugin path differs on every machine. It keeps every key it did not add, and recognises its
own entries by their exact text. An entry you wrote yourself is never changed or removed.

```bash
node <plugin root>/scripts/maestro-sandbox-allow.cjs .                      # preview, writes nothing
! node <plugin root>/scripts/maestro-sandbox-allow.cjs <project> --apply     # add or refresh
! node <plugin root>/scripts/maestro-sandbox-allow.cjs <project> --remove    # take them all out
! node <plugin root>/scripts/maestro-sandbox-allow.cjs <project> --apply --herdr   # also the herdr opt-in
! node <plugin root>/scripts/maestro-sandbox-allow.cjs <project> --apply --user-settings   # also read access to your user settings
! node <plugin root>/scripts/maestro-sandbox-allow.cjs <project> --apply --claude-launcher   # also read access to the claude launcher
```

The preview prints one JSON object. `added` and `removed` are what `--apply` would change,
`upToDate` is true when there is nothing to do, `entries` lists every entry with its reason, and
`applyCommand` is the exact command to run. `broadEntries` lists any wide pattern already in the
file, such as the `node *maestro-install.js*` an older `/maestro-update` suggested. The script
leaves those alone, since you wrote them, but you can delete them once the narrow entries are in.

The skills never run `--apply` or `--remove` themselves. A sandboxed command cannot write settings
files, and the choice of what runs outside the sandbox is yours.
