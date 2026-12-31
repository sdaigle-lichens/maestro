# Sandbox-excluded helpers and pinned runs (`218`, `289`, `339`, `407`, `408`)

Commands that run outside the sandbox while a worker can write around them: where their file may live, how their git calls are hardened, and what a refusal does. Mostly `protected-plugin.ts`. An excluded run is hardened by its environment (`safeGitEnv`), not by `--git-dir`/`--work-tree` on each call, so a later flag cannot undo it.

## Bypasses closed here

| # | Bypass | Rule that closed it | Where |
| --- | --- | --- | --- |
| 6 | A worktree's `.git` file repointed at another worktree's admin folder, so a sandbox-excluded helper acts on the wrong branch | Find the admin folder by its `gitdir` back-pointer and commondir, never by the `.git` file's path alone. The helper runs every git call with explicit `--git-dir`/`--work-tree`. Its identity comes only from the exact command text (task number, worktree real path), never from cwd, env or extra argv. | `advance-branch` (218) |
| 7 | A worker renames an ancestor folder of the excluded helper (`<wt>/.claude`, or any writable parent), plants its own script at the excluded path and has it run outside the sandbox (found by a host probe under bwrap) | A sandbox-excluded command must name a file where no worker can write or rename at ANY level: the installed plugin, never the worktree. A read-only bind does not stop a rename of the parent. Prepare grants the exclusion only when no worker-writable root holds the file (the working folder, temp folders, `allowWrite` and `additionalDirectories` from every settings source, the worktrees' parent). The shared `.git` and main's merged local settings are also writable to the worker ([probe record](host-worker-probe.md)), so this check reads only what prepare can read. | `advanceHelperFor` (218) |
| 19 | A git common dir (`commondir`) in a worktree's admin folder points at another repository, so git reads its config and objects there | Verify the checkout's common dir against main's own admin folder. A `commondir` that points elsewhere refuses the run. | `verifiedCheckouts` (`289`) |
| 20 | A forged main: a folder that copies main's `.git` shape is taken as main, so the run acts on it | Main is the checkout whose `.git` is a real folder, and each worktree is trusted only by its admin folder's `gitdir` back-pointer. Anything else is refused, not treated as main. | `hardenExcludedRun`, `verifiedCheckouts` (`289`) |
| 21 | Shell spellings of git (quotes, `$'...'`, backslashes, globs, `$` in a word, an alias or an external subcommand) hide what git is asked to do | The shell tokenizer refuses what it cannot read with certainty (command substitution, process substitution, a parameter, a glob in a git word). `GIT_COMMANDS` is a built-in allowlist: an alias or external command is refused. | `shellGitPlan`, `GIT_COMMANDS` (`289`) |
| 22 | Command-line config (`git -c key=value`, `GIT_CONFIG_*`) overrides the pinned hardening (hooks, filters, editor, protocols) | `-c` is accepted only for the `SAFE_CLI_CONFIG` keys. Every other use refuses. | `gitGlobalOptions`, `safeGitEnv` (`289`) |
| 23 | A repo config alias, pager or `protocol.<name>.allow`, or a program key (`*.path`, `*.command`), runs a program on the excluded run | `programOverrides` neutralises alias, pager and protocol keys. A program key git reads first-wins that cannot be turned off refuses the run (`FIRST_WINS`, `remote.*.uploadpack`/`receivepack`/`vcs`). `driverOverrides` covers filter, merge and diff drivers. | `programOverrides`, `driverOverrides` (`289`) |
| 24 | An excluded command's scratch folder for git objects sits in a worker-writable temp, so a race plants `info/alternates` or a linked fan-out folder | The scratch folder is made only outside every session-writable root, owned by the user, mode 0700, not a link. See Scratch objects below. | `makeScratchObjects`, `scratchObjectsRefusal` (`212`, `289`) |
| 25 | A link on a candidate scratch parent's path is followed before its checks run | Check each component before use: the candidate itself may not be a link; a link above it must be root's, in a root-owned folder. Re-check after `mkdtemp`. | `untrustedLinkOn` (`289`) |
| 26 | A helper found through `PATH` runs inside an excluded run | An excluded run starts a helper only by absolute path, and only when root owns it and its folder. `/usr/bin/getconf` is the only such helper. | `rootOwnedProgramRefusal`, `darwinScratchParents` (`289`) |
| 37 | A sandboxed session edits `maestro.json`'s `worker_image` or the Dockerfile fragment, then the manager's sandbox-exempt image build runs its `RUN` lines with Docker outside the sandbox | The pinned `image` compares those inputs with the default branch's commit and refuses when they differ (never builds uncommitted text); its build context is a scratch folder outside every writable root; a plugin, marketplace or `~/.docker` folder in a writable root, `DOCKER_CONFIG`, any argument, or a link on the lock path refuses. `docker`, `git`, `node` and `claude` found through `PATH` in a writable folder (real path) refuse, and the run keeps only `PATH` entries outside them (`pinnedToolCheck`). A session-writable local-directory marketplace is never copied: its image folder is made from the installed plugin copies (`withCacheMarketplaces`). Accepted: the `310` race on the lock path. | `committedImageInputs`, `pinnedRoot`, `pinnedBuildRefusal`, `pinnedToolCheck` (`339`) |
| 43 | A shell one guard knew and another did not: the pinned-run planner knew only sh, bash, zsh, dash, ksh and fish, so `ash`, `mksh`, `yash`, `posh`, `lksh`, `oksh`, `pdksh` or `busybox sh` running `-c 'git --git-dir=elsewhere ...'` passed unread (argv form) or was pinned without its script being read (shell-string form) | One set of shell names, the union of every earlier list; a guard never keeps its own. `busybox <applet>` is planned as the applet in both forms; an applet built at run time is refused. The approval guard hook's pre-filter literal, which must run before any bundle loads, is tested against the set. | `SHELL_NAMES`, `isShellProgram` (`shell-names.ts`); `GIT_SPAWN_RUNNERS`, `planGitSpawn`, `shellGitCommands` (`protected-plugin.ts`); `isShellName` (`session-heartbeat.ts`); `INTERPRETER_RUN` (`maestro-approval-guard.js`) (`407`) |
| 44 | A shell or git started through another program: `env`, `nice`, `nohup`, `timeout`, `command`, `exec`, `xargs`, `sudo`, `setsid`, `find -exec`, `time -p`, `flock`, `script -c`, `watch`, `parallel` or `env -S` before `bash -c 'git --git-dir=elsewhere ...'` was pinned without its script being read (shell-string form) or passed unread (argv form) | Behind a listed wrapper program, scan every later word for git or a shell. See Git behind a wrapper below. | `WRAPPER_NAMES`, `wrappedRuns`, `setterAt` (`git-spawn-wrappers.ts`); `commandGit`, `planGitSpawn`, `GIT_SPAWN_RUNNERS` (`protected-plugin.ts`) (`408`) |

## Git behind a wrapper (row 44, `408`)

One list of wrapper programs (`WRAPPER_NAMES`), scanned as `judgeLater` does, with no table of each wrapper's options. The argv and shell-string forms run the same reading.

- **Read:** a shell's `-c` script; an option-attached script, a `--name=` value and any later word holding whitespace, as shell text; `env -S` text, split and read as a command. A script refused under a plain `bash -c` (an assignment) is refused behind a wrapper too.
- **Refused:** a shell reading stdin behind a wrapper; a word built at run time; an assignment or `unset` behind `command`/`exec`/`time`; `env` options or `exec -c` before git or a shell (they may drop the pinned settings); `env GIT_*=`/`PATH=`; `sudo`/`doas` before git; `parallel` reading commands from input.
- **Several commands in one wrapper:** scanned past the first git. Every later shell is read and a second git refuses (`find . -exec git status \; -exec git --git-dir=x status \;`, `watch git status ';' git ...`).
- **Pinned `finish-worker` (`330`)** is an excluded id (`EXCLUDED_IDS`, `protected-plugin.ts`) run as `--project <main> finish-worker`: git only. It skips the channel-folder clean and prints only the gap-report notice (`channels.md`).
- **`exec -c`** counts only when `exec` is a program of the wrapper chain (`exec -c`, `command exec -c`, `command -p exec -c`), never a word another program reads (`kubectl exec -c ctr`). exec's options are not modelled: any word holding a `c` option group between a chain `exec` and the first git or shell counts (`exec -a x -c git status`). Once a group holding `a` is seen, its value may be a shell or git name (`exec -a bash -c git status`), so every later `c` group counts, the shell's own `-c` included.

Accepted false refusals:

- A shell name as a plain argument or the last word (`find . -name bash`, `xargs grep bash`, `timeout 5 pnpm run sh`, `nice git grep bash`, `timeout 5 git log -- sh`).
- git's own later words read as shell text, so a commit message that does not parse refuses (`nice git commit -m "don't stop"`, an unterminated quote).
- An assignment in a container's script (`timeout 600 docker compose -f x.yml exec app sh -c 'CI=1 ...'`).
- A word built at run time, git included (`env $X git status`, `nice -n $N git status`).
- `env -iS '...'` (an option letter before `-S`); an attached option holding a space (`-m'a b'`).
- A second git behind one wrapper (`find . -exec git add {} \; -exec git status \;`).
- Another program's `c` option group between a chain `exec` and a later git or shell (`exec pnpm test -c x git status`); a shell's own `-c` after an `exec -a` group (`exec -a x bash -c 'pnpm test'`, `exec -a x -- bash -c 'git status'`).

Not read: a program missing from the list (`firejail`), `env -i`/`sudo` before a program that starts git itself (`env -i pnpm verify`), an option value read as a command (`parallel --tmpdir /tmp`).

## Refusal contract (`289`)

A refused git call takes the call's own failure path. It never runs, and it never returns a lost outcome.

| Call | What a refusal does |
| --- | --- |
| `spawnSync` | Returns status `1`, `error` set, the reason in `stderr`. Never throws. |
| `spawn`, `exec`, `execFile` | Start a node child that prints the reason and exits `1`; the callback or `exit` event gets the failure. |
| `execSync`, `execFileSync` | Throw `PinnedRefusal`. |
| A verify | A refused verify is `verify-failed`, never a silent pass. |

## Scratch objects for a merge preview (`212`, `289`)

- `SCRATCH_OBJECTS` marks a spawn whose git object folder is a scratch folder. Main's objects are a read-only alternate.
- `makeScratchObjects` tries candidates in order: the darwin temp then cache (from root-owned `/usr/bin/getconf` only), then `XDG_RUNTIME_DIR`, then `/run/user/<uid>`.
- Each candidate must pass `untrustedLinkOn` (row 25), be owned by the user with no group or other write, and lie outside every session-writable root. TMPDIR always counts as one. Then `mkdtemp(maestro-plan-)` and re-check.
- No qualifying parent refuses: the merge preview shows `BLOCKER the merge preview is not run` with `merges=unknown`. It never falls back to the repository.

## Hidden user settings withhold the helper (`309`)

`advanceHelperFor` reads the user settings files (`settings.json` and `settings.local.json` under `~/.claude` and `CLAUDE_CONFIG_DIR`) through `maestro-task-status.cjs user-settings`, one file at a time. A file the sandbox hides makes prepare write no helper entry and print `advanceWhy`, never an empty read. A sandboxed ENOENT is `absent` only when the MAIN checkout's `.claude/settings.local.json` lists that file in `sandbox.filesystem.allowRead` (a worktree's copy does not count); otherwise it is `hidden`. Outside the sandbox nothing changes. If the `user-settings` spawn fails, every file counts as hidden.

## Pinned `finish-worker` for a host worker (`447`)

The exempt form removes a host worker's task worktree and branch only when the records say the session is stopped. This
is a rule against mistakes, not proof: the epic's `state.json` is writable by a sandboxed session.

- **Rule:** `exemptFinishCheck` accepts a host worker only with `finished_at` set, no other unfinished worker recorded for
  the task in any epic or task scope, and a launch record that is missing or says host. Tasks are compared by number
  (`001-a.md`, `001-a`, `001`, `1`, `task-001`, `task:001`, a path). An unfinished worker whose task names no number and
  is not in the tracker also refuses. A host scope or `state.json` that cannot be read, or a `workers` that is not a list
  of objects, refuses naming the file, and removes nothing.
- **Still checked for both runtimes:** the recorded runtime, the task recorded as merged, the branch merged into the main
  checkout's HEAD, the task's own worktree, the run from the main checkout only, and no `--force`. The git proof of the
  merge is what protects work. It runs no teardown or project command and changes no epic record.

Known limits, recorded here:

- `finished_at` sits in the epic's state file, which a sandboxed session can write: it guards against mistakes, it does
  not prove the session is stopped.
- A host worker relaunched without `add-worker` still counts as finished.
- An unfinished worker recorded with no task is not seen by the other-worker check, because nothing ties it to the task.
  Refusing there would let one badly recorded worker block every host cleanup. Accepted by the user, 30 December 2026.
- `git worktree remove` does not refuse because of ignored files.

## Accepted limits

| Limit | Why it stays |
| --- | --- |
| Writable folders are read from settings at prepare time only; `--add-dir` or `/add-dir` at launch or mid-session is not seen, nor a grant added to main's `settings.local.json` after prepare (inferred, not tested) | Settings are the only grant source readable before launch. Prepare fails closed on what it can read. Neither is a boundary: see the [probe record](host-worker-probe.md). |
| The excluded helper's path names the plugin version, so a plugin update stops it until prepare runs again | Fail closed: nothing runs from a stale path. |
| A symlink swapped in after the helper's checks can take one fixed reflog line (macOS) | Git appends through a symlink, but the line is fixed text with a fixed identity, so nothing the worker wrote is logged. |
| `NODE_OPTIONS` preload in an excluded run's env | Follow-up; the env is not sanitised for it (`289`) |
| `render` follows `maestro.json` (the config is trusted, not verified) | Follow-up; the config is the project's own (`289`) |
| Template `!` skill-load commands are not pinned | Follow-up (`289`) |
| The list-then-run config race: git lists the config, then a worker edits it before the run | Accepted; the run reads the config it listed in the same run (`289`) |
| Git under `pnpm` or `make`, or called from a project script | Hardened by env, not pinned to a checkout (`289`) |
| A mid-string `cd` in a shell string | Not proven; refused where the tokenizer sees it (`289`) |
| `*.path` config keys | Accepted; a program key git reads first-wins is refused (row 23) (`289`) |
| `HOME`, `CLAUDE_CONFIG_DIR` and `XDG_RUNTIME_DIR` in an excluded run's env choose which user settings and which scratch candidate are read | Accepted; these are the run's own environment (`289`) |
| `pager`, `config.worktree` alias, `packObjectsHook`, `help.browser` and `diffFilter` are not proven live | Accepted until probed (`289`) |
