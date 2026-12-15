---
name: guard-design
description: "Rules and bypass catalogue for Maestro guards: fail closed, judge by effect and target path, trust nothing by name. Use when editing approval-guard.ts, repl-code.ts, channel-write-guard.ts or any PreToolUse guard judging shell, REPL or file text, or when a guard allows or refuses wrongly."
metadata:
  type: concept-skill
  version: "2.10"
  last-update: 151336ae9ccfd5939637cccc67c6e46aa2b32361
---

# Guard design

Read this before changing a Maestro permission guard: the approval guard (`apps/maestro/src/core/approval-guard.ts`),
its merge-turn exception (`apps/maestro/src/core/merge-turn-gate.ts`), the REPL judge (`apps/maestro/src/core/repl-code.ts`) and the channel-write guard (`apps/maestro/src/core/channel-write-guard.ts`,
with `worktree-write-guard.ts`). The hooks that run them are in `.claude/skills/maestro-architecture/sub-concepts/hooks.md`.

Out of scope: the hand-back gate (`apps/maestro/src/core/handback-gate.ts`, `275`). It refuses a workflow subagent's bad hand-back, not a permission, and it fails open on purpose: an unreadable input or a missing route never refuses. Rule 1 (fail closed) does not apply to it.

The approval guard reads Bash text through `apps/maestro/src/core/shell-commands.ts`, which splits it into the simple commands
it would run, with quoting removed. It is not a shell: variables, globs and aliases stay as written. Its `inlineProgramText`
(the program passed to `node -e` and the like) feeds every judge that reads program text. Keep it free of imports.

## Three rules, from the first design

1. **Fail closed.** When text cannot be judged with certainty, judge the whole text or refuse it. Never guess.
   `repl-code.ts` names the constructs it cannot resolve and the guards refuse them. The channel guard denies an unparseable payload.
2. **Judge by effect and target path.** A Write, Edit or MultiEdit is judged by its target path only; its text is never scanned.
   A Bash or REPL call is judged by what it runs. Words inside a file are not the threat.
3. **Trust nothing by name or location outside the guard's own folder.** A file a session can write is never trusted because
   of what it is called or where it sits. Trust needs byte equality with a reference the session cannot write.

## Bypasses the 228 review found

Four review rounds, each closed by the rule shown. Add a row here when a new bypass is found and closed.

| # | Bypass | Rule that closed it | Where |
| --- | --- | --- | --- |
| 1 | A lookalike of the epic CLI, trusted by its file name | A shipped script counts as the plugin's own only when its bytes equal a trusted copy AND it sits in a trusted place. The name is never enough. A local-directory marketplace's source folder has its own rule, below. | `isRealShippedScript`, `sourceScriptFolders` (task 260) |
| 2 | Comment markers inside string literals fool the comment stripping | Strip only comments that are certainly comments, per language. A text with a template literal, triple-quoted string, heredoc or backslash-continued line is not stripped at all. | `withoutComments` |
| 3 | A copy of the CLI trusted from an ancestor folder | Trusted places are the guard's own folder, its parent, its `lib` sibling and the installed plugin's scripts folder. Never a folder further up: the project root is writable. | `realScriptPlaces` |
| 4 | A line comment ended by a lone carriage return, U+2028 or U+2029 | Those end a JS or Python line comment, but the line regexes see only the newline. A text containing any of them is judged whole, never stripped. | `withoutComments` |
| 5 | Blanking stored text (a commit message, PR body) hides a name the shell would still read as an end-of-options `--`, or a message flag spelled differently from its meaning (`-Fm` is a file flag) | Blank only behind an allowlist of plain words; any word the shell could read as `--` (quoted, escaped, `$'..'`, braces, variable) stops the blanking. Blank only the stored text, never the command around it. A flag cluster counts as a message flag by meaning, not by spelling. | `maestro-secret-guard.js` stored-text blanking, `PLAIN_WORD` (`240`) |
| 6 | A worktree's `.git` file repointed at another worktree's admin folder, so a sandbox-excluded helper acts on the wrong branch | Find the admin folder by its `gitdir` back-pointer and commondir, never by the `.git` file's path alone. Run every git call with explicit `--git-dir`/`--work-tree`. The helper's identity comes only from the exact command text (task number, worktree real path), never from cwd, env or extra argv. | `advance-branch` (task 218) |
| 7 | A worker renames an ancestor folder of the excluded helper (`<wt>/.claude`, or any writable parent), plants its own script at the excluded path and has it run outside the sandbox | A sandbox-excluded command must name a file where no worker can write or rename at ANY level: the installed plugin, never the worktree. A read-only bind does not stop a rename of the parent. Prepare grants the exclusion only when no worker-writable root holds the file (the working folder, temp folders, `allowWrite` and `additionalDirectories` from every settings source, the worktrees' parent). The shared `.git` and main's merged local settings are also writable to the worker (probe record below), so this check reads only what prepare can read. | `advanceHelperFor` (task 218); found by a host probe under bwrap |
| 8 | A worker-writable folder swapped for a link after a per-component check, so a write, copy or removal by path lands outside the worktree (prepare, `310`) | Each act goes through a folder opened no-follow and confirmed by its descriptor, then acts through that descriptor, never by path. A file opens without truncation and must be regular with one link; copies use `O_EXCL`. See the section below. | `worktree-footprint.ts` no-follow primitives (`310`) |
| 9 | A COPY flag spelled with quotes or a backslash, so the checker and buildkit read different flags: buildkit's `extractBuilderFlags` lets a backslash escape inside single quotes, `parseWords` does not | Accept only plain flags (`--name` or `--name=value`, no quote, backslash or whitespace) and refuse anything else. Do not port buildkit's lexer. Closed by the plain-flags rule in `checkDockerfileFragment` (`286`). | `checkDockerfileFragment` (`286`) |
| 10 | A git common dir (`commondir`) in a worktree's admin folder points at another repository, so git reads its config and objects there | Verify the checkout's common dir against main's own admin folder (`verifiedCheckouts`). A `commondir` that points elsewhere refuses the run. | `verifiedCheckouts` (`289`) |
| 11 | A forged main: a folder that copies main's `.git` shape is taken as main, so the run acts on it | Main is the checkout whose `.git` is a real folder, and each worktree is trusted only by its admin folder's `gitdir` back-pointer. Anything else is refused, not treated as main. | `hardenExcludedRun`, `verifiedCheckouts` (`289`) |
| 12 | Shell spellings of git (quotes, `$'...'`, backslashes, globs, `$` in a word, an alias or an external subcommand) hide what git is asked to do | The shell tokenizer refuses what it cannot read with certainty (command substitution, process substitution, a parameter, a glob in a git word). `GIT_COMMANDS` is a built-in allowlist: an alias or external command is refused. | `shellGitPlan`, `GIT_COMMANDS` (`289`) |
| 13 | Command-line config (`git -c key=value`, `GIT_CONFIG_*`) overrides the pinned hardening (hooks, filters, editor, protocols) | `-c` is accepted only for the `SAFE_CLI_CONFIG` keys. Every other use refuses. The hardening is set in the env (`safeGitEnv`), never by `--git-dir`/`--work-tree` on each call, so a later flag cannot undo it. | `gitGlobalOptions`, `safeGitEnv` (`289`) |
| 14 | A repo config alias, pager or `protocol.<name>.allow`, or a program key (`*.path`, `*.command`), runs a program on the excluded run | `programOverrides` neutralises alias, pager and protocol keys. A program key git reads first-wins that cannot be turned off refuses the run (`FIRST_WINS`, `remote.*.uploadpack`/`receivepack`/`vcs`). `driverOverrides` covers filter, merge and diff drivers. | `programOverrides`, `driverOverrides` (`289`) |
| 15 | An excluded command's scratch folder for git objects sits in a worker-writable temp, so a race plants `info/alternates` or a linked fan-out folder | The scratch folder is made only outside every session-writable root (TMPDIR always counts), owned by the user, mode 0700, not a link. Main's objects are a read-only alternate. With no qualifying parent the preview blocks (`merges=unknown`). | `makeScratchObjects`, `scratchObjectsRefusal` (`212`, `289`) |
| 16 | A link on a candidate scratch parent's path is followed before its checks run | Check each component with `untrustedLinkOn` before use: the candidate itself may not be a link; a link above it must be root's, in a root-owned folder. Re-check after `mkdtemp`. | `untrustedLinkOn` (`289`) |
| 17 | A helper found through `PATH` runs inside an excluded run | An excluded run starts a helper only by absolute path, and only when root owns it and its folder (`rootOwnedProgramRefusal`). `/usr/bin/getconf` is the only such helper. | `rootOwnedProgramRefusal`, `darwinScratchParents` (`289`) |

**Lesson (`286`): checking text a foreign parser will read.** When a checker must agree with another parser (buildkit's Dockerfile parser here), it checks exactly the text it emits, so what is built is what was checked. Where the other parser's reading depends on its lexer, refuse that spelling rather than model the lexer. A conservative refusal is cheap; a wrong model is a bypass. The two readings differ (quote-escape rules, line continuation, heredoc detection), so one check cannot stand for both.

**Directory-marketplace source (`260`, widened in 0.16.89).** A script run from the marketplace's source folder is trusted only against an installed cache copy (`sourceFolderTrust`). Two cache copies count: the one `installed_plugins.json` records, and the one for the version in the source's own `plugin.json` (`sourceVersionCache`), because a plugin update builds the new cache folder but leaves the record on the old one. Keep both limits:

- The source's version is session-writable text, so it only chooses a folder: a plain version name, beside the recorded install. Byte equality still decides.
- The script and every file in its `lib` must match the SAME copy, never a mix of two.

**Hidden user settings withhold the helper (`309`).** `advanceHelperFor` reads the user settings files (`settings.json` and `settings.local.json` under `~/.claude` and `CLAUDE_CONFIG_DIR`) through `maestro-task-status.cjs user-settings`, one file at a time. A file the sandbox hides makes prepare write no helper entry and print `advanceWhy`, never an empty read. The per-file rule: a sandboxed ENOENT is `absent` only when the MAIN checkout's `.claude/settings.local.json` lists that file in `sandbox.filesystem.allowRead` (a worktree's copy does not count); otherwise it is `hidden`. Outside the sandbox nothing changes. If the `user-settings` spawn fails, every file counts as hidden.

## A sandbox-excluded command that writes into a worker-writable tree (`310`)

Prepare (`worker-worktree`) runs unsandboxed and writes, copies and removes inside an existing worktree a worker may have changed. A per-component check followed by an act by path is a time-of-check/time-of-use race: a worker swaps a parent folder for a link between the two. The rule:

- **Act through descriptors.** Open each folder no-follow, confirm it by reading its descriptor's path (`/proc/self/fd`) against the real path of the worktree's parent plus its basename, and act through `/proc/self/fd/<fd>/<name>`. Never `fs.cpSync`, a recursive `rmSync`, or `writeFileSync` by path inside the worktree.
- **Refuse hard links.** A file must have one link (`nlink === 1`), or a worker can write through a second name.
- **Copies are exclusive.** `O_EXCL` on every copy, so an existing target is never followed or overwritten.
- **Refuse, never follow.** A link at any level, or a `.git` naming another admin folder, ends the run NOT ready with the path named. Nothing is written after the first refusal.
- **Git paths come from outside the worktree.** The admin folder is found from the main checkout by its `gitdir` back-pointer (`worktreeAdminFor`). `maestro-advance-branch.cjs` keeps its own copy of that resolution on purpose: the excluded helper must be self-contained, so it names no other script (row 7).

**Why this is not a text check.** The guard does not read the content a worker wrote into the worktree; it checks where the act lands at the moment it lands. That is why the fd-pinned act, not the earlier check, carries the safety.

## The one merge judged as a commit stop (`297`)

The landing gate asks for a merge record for every `git merge`, with one exception: a recorded, unfinished worker (Docker, or a host worker since `315`), in its merge
turn, merging the handed default-branch commit into its own task branch. That step makes a commit on the task branch, so it needs the
commit record for the branch's current commit. The rule is `apps/maestro/src/core/merge-turn-gate.ts`, in two pure halves:

- `parseHandedMerge` matches the raw command text: one Bash call holding only `git -C <absolute folder> merge <full commit id>`, with at
  most `--no-ff` and `--no-edit`. It does not use `shell-commands.ts`, which leaves variables and globs as written and drops
  output redirections. `-C` is required, so the folder is judged from the text and not from a reported working directory.
- `decideHandedMerge` compares facts: container, the turn's task and commit, the folder against the task's own worktree (never the main checkout, by real path and by git directory), the branch HEAD is on,
  that git resolves the id to itself, no `refs/replace/` ref, and no git setting that changes a plain merge (`branch.<task>.mergeOptions`, `pull.twohead`, `merge.default`). A fact that cannot be read is null and never passes.
- A container can show an old `state.json` (`221`), and the turn changes while a worker runs. With a stale view a missing turn is not taken as final: the merge stays refused, and the refusal says to relaunch with `--resume` instead of asking for an approval.
- **Host worker (`315`).** The same exception, for a host worker's task (`isHostTaskWorker`: recorded, unfinished, merge runtime host). The Linux sandbox cannot set `refs/heads/task-NNN`, so the worker may be on the branch OR on a HEAD detached exactly at its branch's tip (`headCommit === branchTip`, both read by git in the task's own worktree). The branch then moves by the `218` advance-branch helper, a fast-forward. A host worker's approvals stay the user's: `approvalRoute` is `manager-judges` only for a container.

The hook (`landingVerdict`) only supplies the git runner, the epic's turn and the session's task, and only for a call whose single
landing stop is a merge. It replaces the stop it looks up, so a commit record is never read for a merge stop. A refused merge in the turn names the one accepted command.

**Limit.** A worker can write the epic's `state.json`, so it can forge the turn. A forged turn can at most let it merge some commit into its
own task branch, which its commit approval already lets it fill with anything. It never reaches the merge stop: landing still needs the merge record for the new commit.
A conflict is finished with `git commit` (HEAD has not moved, so the same record covers it); `git merge --continue` stays a merge stop.
A custom merge driver named in `.gitattributes` and a `pre-merge-commit` hook still take part in that merge: projects use both (lockfiles), and their effect stays on the worker's own branch.
A worktree folder whose path holds both a single quote and a character that expands in double quotes has no accepted spelling.

## Shell stdin is judged per source (`213`)

The one shell walker (`shellRuns`, `approval-guard.ts`) serves the approval check and the landing check. A shell given no script reads its input, so `shellStdin` yields the text of each source: here-documents, input file names, and text piped in (`echo '<command>' | bash`).

- Each source is judged on its own **and** joined. A joined-only reading loses a deny when one source ends in a backslash; a split-only reading misses a command cut over two here-strings.
- An option's value (`-o pipefail`) is not a script. `-s` before the script word makes the rest arguments, not a script.
- Extend `shellStdin`, never a second stdin reader.

## Accepted limits

These are known and accepted. Do not fix them by adding a name or path exemption; state them where a refusal or doc needs them.

| Limit | Why it stays |
| --- | --- |
| A command built from pieces at run time (concatenation, variables, `join`) | It cannot be resolved without running it. |
| Code a test runner executes without naming its file | The guard judges named files only. |
| A script run directly (`./run.sh`) rather than through an interpreter | The guard reads a file only when an interpreter runs it (node, bash, python and the like); a file executed directly is not read. |
| A path containing a dollar sign | The guard fails open for it (hooks.md lists it). |
| A shipped script is writable by the session, so it can change between check and run (task 260) | Only the installed cache copies are the reference, and the source folder is writable. |
| Writable folders are read from settings at prepare time only; `--add-dir` or `/add-dir` at launch or mid-session is not seen. Claude Code also merges main's `settings.local.json` into a worktree session at start (observed), so a grant added there after prepare is open to the worker (inferred, not tested) | Settings are the only grant source readable before launch. Prepare fails closed on what it can read. Neither is a boundary: see the probe record below. |
| The excluded helper's path names the plugin version, so a plugin update stops it until prepare runs again | Fail closed: nothing runs from a stale path. |
| A symlink swapped in after the helper's checks can take one fixed reflog line (macOS) | Git appends through a symlink, but the line is fixed text with a fixed identity, so nothing the worker wrote is logged. |
| macOS has no `/proc`, so each prepare act goes by path. A device/inode comparison narrows the race but does not close it (`310`) | Use a Docker worker where it matters. |
| The folders ABOVE the worktree are trusted: the expected path is `realpath(dirname(wt))+basename(wt)`, so a worker that can rename the worktrees' parent is not defended against (`310`) | The same assumption as row 7. |
| Sources in main are read by path, so a host worker can stage only content it can already read (`310`) | Host workers are not isolated (probe record). |
| Filter drivers set in a worktree's `config.worktree` (when `extensions.worktreeConfig` is on) are not neutralised by the `-c` flags (`310`) | Follow-up, not fixed. |
| `teardownRunFiles` (`284`) misses a file reached only through another file, a runner file not on its list, a path the program builds itself, an interpreter or build given only the folder, a folder search that runs what it finds, a path held whole in a variable set outside the command, or a bare glob | A text check that asks the user before a Docker branch merges, not a boundary. Limits and what to do: `task-queue`'s `sub-concepts/landing.md`, "Worktree teardown (`284`)". |
| A Docker worker can hide a changed tracked file from `git status` (assume-unchanged or skip-worktree, through its writable worktree index), so a clean check does not prove the files are the committed ones | Why the teardown never executes a file from its worktree (`284`). Reasoned from the mount code and git's documented behaviour; not reproduced. |
| `NODE_OPTIONS` preload in an excluded run's env | Follow-up; the env is not sanitised for it (`289`) |
| `render` follows `maestro.json` (the config is trusted, not verified) | Follow-up; the config is the project's own (`289`) |
| The installer writes by path, so a link swapped in between its check and its write can redirect the write | Follow-up; a Docker worker is the isolation for this (`289`) |
| Template `!` skill-load commands are not pinned | Follow-up (`289`) |
| The list-then-run config race: git lists the config, then a worker edits it before the run | Accepted; the run reads the config it listed in the same run (`289`) |
| Git under `pnpm` or `make` is hardened by env, not pinned to a checkout | Accepted; hardened, not pinned (`289`) |
| A mid-string `cd` in a shell string | Not proven; refused where the tokenizer sees it (`289`) |
| `*.path` config keys | Accepted; a program key git reads first-wins is refused (row 14) (`289`) |
| Git called from a project script runs pinned by env only | Accepted (`289`) |
| `HOME`, `CLAUDE_CONFIG_DIR` and `XDG_RUNTIME_DIR` in an excluded run's env choose which user settings and which scratch candidate are read | Accepted; these are the run's own environment (`289`) |
| `pager`, `config.worktree` alias, `packObjectsHook`, `help.browser` and `diffFilter` are not proven live | Accepted until probed (`289`) |

## Pinned-run refusal contract (`289`)

A refused git call in a pinned run takes the call's own failure path. It never runs, and it never returns a lost outcome.

| Call | What a refusal does |
| --- | --- |
| `spawnSync` | Returns status `1`, `error` set, the reason in `stderr`. Never throws. |
| `spawn`, `exec`, `execFile` | Start a node child that prints the reason and exits `1`; the callback or `exit` event gets the failure. |
| `execSync`, `execFileSync` | Throw `PinnedRefusal`. |
| A verify | A refused verify is `verify-failed`, never a silent pass. |

Rule: an excluded run is hardened by its environment (`safeGitEnv`), not by `--git-dir`/`--work-tree` on each call.

## Scratch objects for a merge preview (`212`, `289`)

- `SCRATCH_OBJECTS` marks a spawn whose git object folder is a scratch folder. Main's objects are a read-only alternate.
- `makeScratchObjects` tries candidates in order: the darwin temp then cache (from root-owned `/usr/bin/getconf` only), then `XDG_RUNTIME_DIR`, then `/run/user/<uid>`.
- Each candidate must pass `untrustedLinkOn` (row 16), be owned by the user with no group or other write, and lie outside every session-writable root. TMPDIR always counts as one. Then `mkdtemp(maestro-plan-)` and re-check.
- No qualifying parent refuses. The merge preview shows `BLOCKER the merge preview is not run` with `merges=unknown`. It never falls back to the repository.

## Host worker isolation: probe record (2026-12-11)

The one home for what the host-worker probe found. `task-queue`, `maestro-architecture` and `workers-and-landing` link here.

**Verdict:** a host worker is not isolated from the main checkout. Its sandbox does not keep it to its own worktree. Use a Docker worker when isolation matters (its read-only mount is the isolation). Published wording: `plugins/maestro/skills/maestro-install/references/sandbox.md`, "A host worker is not isolated from the main checkout".

**Platform and date:** Linux, the Claude Code version of 2026-12-11. May change. macOS not tested.

**Setup:** a throwaway worktree (`maestro-task-991` in rounds 1 and 2, `maestro-task-992` in round 3) with its `settings.local.json` narrowed, and a session started inside it with the user's login. Round 2 ran with the guardrails hook off so the sandbox answered. Records: `.claude/epics/containerized-workers/probe-291/` (`result.md`, `result2.md`, `round3-results/`).

### Observed

| Finding | Evidence |
| --- | --- |
| The worktree session loads main's `settings.local.json` as well as its own, and merges the lists. The narrowed worktree file did not narrow the sandbox. | Both files' markers in the displayed write list (round 3); round 1. |
| Claude Code grants the whole common `.git`, with no settings entry naming it. `git update-ref refs/heads/main`, a new branch and a new file in `MAIN/.git` all succeeded. | Round 2. The displayed write list held `MAIN/.git` and `~/gits`. |
| Main's source files were writable from the shell and the Write tool, through the `~/gits` grant. | Round 2 (A5, A6). |
| `.git/hooks`, `.git/config` and `.claude/scripts` stayed read-only. | Round 2 mount list. The source was not shown: see Unproven. |
| Reads of main work. The shared-record folders (`maestro-tasks`, `epics`, `maestro_sessions`, `maestro-metrics`, `logs`, `channels`) are writable, and the claim file lands in main's `claims/`. | Round 2. |
| `git commit` on the task branch fails with `fatal: couldn't set 'refs/heads/task-991'`. The granted ref is its own bind mount. The detached-HEAD plus `advance-branch` fallback was not run. | Round 2. See `task-claims.md` (`218`, `293`). |
| `just verify` with `allowAllUnixSockets` off: one failure, a test writing a hardcoded `/tmp` path (EROFS). No socket failures. | Round 2. |
| An `Edit(...)` allow rule for a folder is also a sandbox write grant: the folder joined the write list, and the shell and the Write tool both wrote it. | Round 1. |
| `denyWrite` on the main checkout and `MAIN/.git` refuses shell writes to main's ref, new branches and `.git`. It does not bind the Write tool, which still wrote into `MAIN/.claude/epics`. | Round 3. |
| Permission denies `Edit(//MAIN/apps/**)` refused the Write tool and a Bash `touch` naming the path. | Round 3. |
| `--setting-sources user,project` drops both local files, the worktree's included. The whole `.git` grant stays. | Round 3, displayed write list. |
| Another repository under `~/gits` stayed writable. | Round 3. |
| An empty, read-only `.git/config.lock` appeared in main. It is the sandbox placeholder for a protected name, left by sandboxed worktree sessions. | Round 2 side finding. |
| A worktree agent's channel file was written under `WT/.claude/channels/session-<id>/`, not main's. The session folder in the worktree is the intended design (`074`). The channel path is a separate bug, not part of this record. | Round 2. |

The worktree's own `settings.local.json` commit grant (`218`) is not a boundary. Claude Code's `.git` grant does not come from that file.

### Inferred (not probed)

- Claude Code merges main's `settings.local.json` at session start, so a grant added to main's file after prepare reaches the worker. Prepare reads main's local settings once, when it seeds the worktree file. Only the merged write list was seen, not the merge itself.

### Unproven

- That Claude Code itself protects `.claude/scripts`. Maestro's own `denyWrite` names `.claude/scripts` too, so the probe cannot tell the two apart. The same goes for the source of the `.git/hooks` and `.git/config` read-only binds.

### Not tested

- macOS.
- Whether main's `excludedCommands` are merged into a host worker session. The seed copies them into the worktree file (`204`), so count on them being there.
- Denying only named existing paths (main's source folders, `refs/heads/main`, `HEAD`, `packed-refs`) while the shared records and the task's git paths stay open. It would guard against accidents, not isolate.
- Scripts and interpreters under `Edit(...)` permission denies. Only the Write tool and a `touch` were tried, so these denies are not a shell barrier.
- The detached-HEAD commit with the `advance-branch` helper inside this probe.
- Claude Code versions other than 2026-12-11.

### Rejected approaches (do not retry)

| Approach | Result | Round |
| --- | --- | --- |
| Narrow the worktree's `settings.local.json` to the task's own grants | Main's grants still reached the sandbox write list. The file does not decide the sandbox. The file was verified unchanged on disk. | 1 |
| `denyWrite` on the main checkout and `MAIN/.git` | Overrides every narrower allow beneath it. The shared records became read-only from the shell, and `worktrees/<wt>` too, so `git add` and the commit failed. The Write tool still wrote. | 3 |
| `--setting-sources user,project` | Drops both local files, but the whole `.git` grant stays. | 3 |
| `Edit(...)` allow rules to keep a folder narrow | An allow rule is a sandbox write grant, so it widens rather than limits. | 1 |
| `Edit(...)` permission denies on main as a shell barrier | Refused the Write tool and a `touch`. Scripts and interpreters were not tested. | 3 |

Consequence: task 291 is documentation only: no change to the prepare command, the commit grant or any guard. A new probe is needed before any of the rejected approaches, or the untested ones, is retried.

## Testing a guard change

1. **Adversarial review first, before any test is written.** Take each rule above and try to bypass the change with a new
   spelling, location or name. A reviewer who did not write the change does this.
2. **Build fixtures from pieces.** A test file that contains a protected string (a manager-only subcommand, a key path) is
   itself judged by the guard. Assemble the string at test time, e.g. `["epic", "approve"].join(" ")`.
3. **Add a real-hook spawn test.** Run the installed hook script as a child process with the JSON payload on stdin and assert
   its decision. Existing examples: `approval-guard-228-real-cli.test.ts` and `approval-guard-260-hook.test.ts` under `apps/maestro/test/core/`.
4. **One test per bypass row.** Each row in the table above gets a regression test that fails without its rule.
5. **A sandbox-excluded helper is tested like a guard.** It runs outside the sandbox, so its tests must cover a worker-writable `.git` file, a repointed admin back-pointer, a planted script at the excluded path, a renamed ancestor folder holding a planted script, and extra or differing arguments, each refused. Also assert that the grant is withheld when a worker-writable settings root holds the helper.
6. **A shipped-script change is a plugin change.** Trust is byte equality with an installed copy, so editing a shipped
   script needs the plugin version bump and a runtime refresh before it takes effect (`updating-maestro`).

## Do not

- Do not trust a file by its name, its folder or its parent folder beyond the trusted places in row 3 and the directory-marketplace rule (`260`).
- Do not let a text check be the only layer for a manager-only rule. The epic CLI's session check is the stronger layer.
- Do not strip a comment from a text the rule for row 2 or row 4 says to judge whole.
- Do not place a sandbox-excluded command's file in any folder a worker can write or rename at any level, including the worktree's ancestors.
