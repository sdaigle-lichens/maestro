---
name: guard-design
description: "Rules and bypass catalogue for Maestro guards: fail closed, judge by effect and target path, trust nothing by name. Use when editing approval-guard.ts, repl-code.ts, channel-write-guard.ts, a PreToolUse guard or the approval relay, or when a guard allows or refuses wrongly."
metadata:
  type: concept-skill
  version: "2.33"
  last-update: 2521d435ca2480976986faec10bda897ec7e3db8
---

# Guard design

Read this before changing a Maestro permission guard: the approval guard (`apps/maestro/src/core/approval-guard.ts`),
its merge-turn exception (`apps/maestro/src/core/merge-turn-gate.ts`), the REPL judge (`apps/maestro/src/core/repl-code.ts`) and the channel-write guard (`apps/maestro/src/core/channel-write-guard.ts`,
with `worktree-write-guard.ts`), or the approval relay (`manager-approval.ts`, `worker-delivery.ts`, the approval commands in `epics.ts`, and the recording and question-gate hooks). The hooks that run them are in `.claude/skills/maestro-architecture/sub-concepts/hooks.md`.

**The guarded-file list (`346`).** `.claude/skills/guard-design/guarded-files.txt` lists the guard, approval-relay and gate-hook files, and the writers of the code-built session plan (`348`) that the review gates read. `scripts/guard-diff-check.mjs` matches a Backend run's diff against it and prints `cold-review` or `skip`, which decides whether the run takes the `@reviewer--cold-review` step (the generated agent of the "cold review" step) after the manager review. A task that adds, renames or removes such a file updates the list in the same change; a file missing from it skips the cold review.

Out of scope: the hand-back gate (`apps/maestro/src/core/handback-gate.ts`, `275`). It refuses a workflow subagent's bad hand-back, not a permission, and it fails open on purpose: an unreadable input or a missing route never refuses. Its refusals are capped at 3 a run (`395`): a different wrong label is refused again, a channel-file path every time, the same wrong label once (`mayRefuseAgain`); the rule is in `maestro-architecture`'s hooks sub-concept ("Refusals per run"). Rule 1 (fail closed) does not apply to it.

The approval guard reads Bash text through `apps/maestro/src/core/shell-commands.ts`, which splits it into the simple commands
it would run, with quoting removed. It is not a shell: variables and aliases stay as written (script and program words with globs are expanded by the real shell in the approval guard, see `316` below). Its `inlineProgramText`
(the program passed to `node -e` and the like) feeds every judge that reads program text. Keep it free of imports.

## Three rules, from the first design

1. **Fail closed.** When text cannot be judged with certainty, judge the whole text or refuse it. Never guess.
   `repl-code.ts` names the constructs it cannot resolve and the guards refuse them. The channel guard denies an unparseable payload.
2. **Judge by effect and target path.** A Write, Edit or MultiEdit is judged by its target path only; its text is never scanned.
   A Bash or REPL call is judged by what it runs. Words inside a file are not the threat.
3. **Trust nothing by name or location outside the guard's own folder.** A file a session can write is never trusted because
   of what it is called or where it sits. Trust needs byte equality with a reference the session cannot write. A host script a container is told to run is trusted only when it and every folder up to the main checkout sit on a read-only mount (EROFS), never on EACCES (`trustedHostScript`, `392`).

## A renamed fork of a confined agent (`346`)

A project fork of `reviewer` or `refactor` (for example `reviewer--cold-review`, the generated agent of the cold review step) is channel-only too. `isChannelOnlyAgent` in `channel-write-guard.ts` reads the template's name from the fork's record in `.claude/agent-forks.json` (`forkTemplateOf`, `fork-template.ts`), never from the agent file's frontmatter, which a session can write. The records it reads are those of the project folder and the main checkout, from `forkRecordRoots` (`fork-template.ts` since `350`, shared with the role lookup `roleOf`). A fork with no record is judged by its own name. An unreadable record, for an agent that has a project agent file, counts as confined. A record only adds confinement: a name in `CHANNEL_ONLY_AGENTS` stays confined whatever a record says.

## The Skill refusal names SKILL.md paths (`358`)

`tools.Skill` stays refused to a channel-only agent in a Code Mode snippet (the 223 check). The refusal text (`skillRefusalNote` in `channel-write-guard.ts`, picked by `isSkillToolRefusal` in `repl-code.ts`) names each injected skill's `SKILL.md` as an absolute path to Read. `skillReadPaths` (`skill-resolve.ts`) tries the agent's worktree, then the project folder, then the main checkout, and takes the first root that holds the id with a readable file. A skill no root holds (a plugin skill in the plugin cache) is named as not readable there, with no path. The path text never changes a verdict: every other refusal of the 223 check is as before. Pinned by `skill-read-358.test.ts` and `skill-read-358-hooks.test.ts`.

## Shared guard helpers (`364`)

- **One descriptor check.** `openCheckedFile` (`descriptor-check.ts`) opens no-follow and confirms by `fstat` (regular file, one link). Callers keep their own path walk, size cap and result shape. `gate-project`'s `readOwnConfigText` and `worktree-footprint` do not use it.
- **One no-follow file module.** The descriptor-based acts live in `no-follow-fs.ts` (`310`, `387`): `inFolder`, `writeAtomicNoFollow`, `createFileNoFollow`, `readFileNoFollow`, `readDirNoFollow`, `unlinkEntry`. `worktree-footprint.ts` re-exports the old names. A refusal is `WorktreeLinkRefusal`, shown with `withLinkAdvice`. Do not add a second no-follow walk.
- **One write-tool list.** `WRITE_TOOLS` and `WRITE_TOOL_PATH_KEYS` (`write-tools.ts`) are the only list of write tools and their target key. Add a write tool there, never in a guard. The module imports nothing, so every hook bundle carries it without a new import.
- **Bookkeeping lists stay three.** `landing-guards.ts`, `merge-trust.ts` and `epic-boundary.ts` each answer a different question. Do not merge them.

## Bypasses the 228 review found

Four review rounds, each closed by the rule shown. Add a row here when a new bypass is found and closed. A row whose mechanism lives in a file missing from `guarded-files.txt` adds that file to the list in the same change (`346`); the Where column names symbols, so find the files from those names.

| # | Bypass | Rule that closed it | Where |
| --- | --- | --- | --- |
| 1 | A lookalike of the epic CLI, trusted by its file name | A shipped script counts as the plugin's own only when its bytes equal a trusted copy AND it sits in a trusted place. The name is never enough. A local-directory marketplace's source folder has its own rule, below. | `isRealShippedScript`, `sourceScriptFolders` (task 260) |
| 2 | Comment markers inside string literals fool the comment stripping | Strip only comments that are certainly comments, per language. A text with a template literal, triple-quoted string, heredoc or backslash-continued line is not stripped at all. | `withoutComments` |
| 3 | A copy of the CLI trusted from an ancestor folder | Trusted places are the guard's own folder, its parent, its `lib` sibling and the installed plugin's scripts folder. Never a folder further up: the project root is writable. | `realScriptPlaces` |
| 4 | A line comment ended by a lone carriage return, U+2028 or U+2029 | Those end a JS or Python line comment, but the line regexes see only the newline. A text containing any of them is judged whole, never stripped. | `withoutComments` |
| 5 | Blanking stored text (a commit message, PR body) hides a name the shell would still read as an end-of-options `--`, or a message flag spelled differently from its meaning (`-Fm` is a file flag) | Blank only behind an allowlist of plain words; any word the shell could read as `--` (quoted, escaped, `$'..'`, braces, variable) stops the blanking. Blank only the stored text, never the command around it. A flag cluster counts as a message flag by meaning, not by spelling. | `maestro-secret-guard.js` stored-text blanking, `PLAIN_WORD` (`240`) |
| 6 | A worktree's `.git` file repointed at another worktree's admin folder, so a sandbox-excluded helper acts on the wrong branch | Find the admin folder by its `gitdir` back-pointer and commondir, never by the `.git` file's path alone. Run every git call with explicit `--git-dir`/`--work-tree`. The helper's identity comes only from the exact command text (task number, worktree real path), never from cwd, env or extra argv. | `advance-branch` (task 218) |
| 7 | A worker renames an ancestor folder of the excluded helper (`<wt>/.claude`, or any writable parent), plants its own script at the excluded path and has it run outside the sandbox | A sandbox-excluded command must name a file where no worker can write or rename at ANY level: the installed plugin, never the worktree. A read-only bind does not stop a rename of the parent. Prepare grants the exclusion only when no worker-writable root holds the file (the working folder, temp folders, `allowWrite` and `additionalDirectories` from every settings source, the worktrees' parent). The shared `.git` and main's merged local settings are also writable to the worker (probe record below), so this check reads only what prepare can read. | `advanceHelperFor` (task 218); found by a host probe under bwrap |
| 8 | A worker-writable folder swapped for a link after a per-component check, so a write, copy or removal by path lands outside the worktree (prepare, `310`) | Each act goes through a folder opened no-follow and confirmed by its descriptor, then acts through that descriptor, never by path. A file opens without truncation and must be regular with one link; copies use `O_EXCL`. See the section below. | `no-follow-fs.ts` no-follow primitives (`310`, moved from `worktree-footprint.ts` in `387`) |
| 9 | A COPY flag spelled with quotes or a backslash, so the checker and buildkit read different flags: buildkit's `extractBuilderFlags` lets a backslash escape inside single quotes, `parseWords` does not | Accept only plain flags (`--name` or `--name=value`, no quote, backslash or whitespace) and refuse anything else. Do not port buildkit's lexer. Closed by the plain-flags rule in `checkDockerfileFragment` (`286`). | `checkDockerfileFragment` (`286`) |
| 10 | A shell given its script after an option bundle (`bash -eo file`, `bash -o pipefail file`), its file never read | Read the script file the shell runs, whatever options come before it. | `judgeScriptFile` (316) |
| 11 | A shell reading its script from stdin (`/dev/stdin`, bare `-s`, options from a variable, an unquoted echo-into-shell pipe) | Judge the text fed on each input source; a variable option word is unread. | `shellStdin` (316) |
| 12 | A script given by input redirection (`bash < file`), judged by the file's name only; a zsh pipeline read before a here-string | Judge the redirected file's contents, as for a file argument. | `shellStdin` (316) |
| 13 | A glob script word (`bash r*.sh`, `node {a,b}.js`) judged as a literal name, so a dirty file it names is never read | Expand the word with the real shell and judge every file it names; a word that cannot be expanded is refused. | `shellExpand` (316) |
| 14 | A script the same line writes before it runs (`cp x run.sh; bash run.sh`), or a missing script that an earlier command on the line would create | Same-line write targets (`lineWrites`) and a missing script on a line that runs first both refuse. | `writtenOnLine`, `runsFirst` (316) |
| 15 | A shell behind an unknown wrapper (`flock /tmp/x -c 'bash run.sh'`, `doas bash run.sh`) | `judgeLater` scans every later word for a shell, interpreter or recorder. | `judgeLater` (316) |
| 16 | Startup files and env options: `BASH_ENV=f`, `ENV=f`, `ZDOTDIR=d`, `env -S 'bash run.sh'`, `--rcfile=f` | Each startup file is a script word of the shell it starts; `env -S` is split into words first. | `lineEnvFiles`, `envSplit` (316) |
| 17 | A shell text or argument list inside program text (`node -e "execSync('bash run.sh')"`, `execFileSync("bash", ["run.sh"])`), or a decoded escape (`\x62ash`) | Judge each string literal raw and decoded (`decodeLiteral`); judge an argument list as a line of words. | `judgeProgramShells`, `argumentLists` (316) |
| 18 | A shell text built by substitution or variable on the call's line (`bash -c "echo $X"`, `eval "$(...)"`, `printf "%s" "$X" \| bash`), or a variable program word (`$X run.sh`) | `built` refuses on the call's own line; a variable program word is judged as a shell at SECONDARY reach. | `builtText`, `judgeCommand` (316) |
| 19 | A git common dir (`commondir`) in a worktree's admin folder points at another repository, so git reads its config and objects there | Verify the checkout's common dir against main's own admin folder (`verifiedCheckouts`). A `commondir` that points elsewhere refuses the run. | `verifiedCheckouts` (`289`) |
| 20 | A forged main: a folder that copies main's `.git` shape is taken as main, so the run acts on it | Main is the checkout whose `.git` is a real folder, and each worktree is trusted only by its admin folder's `gitdir` back-pointer. Anything else is refused, not treated as main. | `hardenExcludedRun`, `verifiedCheckouts` (`289`) |
| 21 | Shell spellings of git (quotes, `$'...'`, backslashes, globs, `$` in a word, an alias or an external subcommand) hide what git is asked to do | The shell tokenizer refuses what it cannot read with certainty (command substitution, process substitution, a parameter, a glob in a git word). `GIT_COMMANDS` is a built-in allowlist: an alias or external command is refused. | `shellGitPlan`, `GIT_COMMANDS` (`289`) |
| 22 | Command-line config (`git -c key=value`, `GIT_CONFIG_*`) overrides the pinned hardening (hooks, filters, editor, protocols) | `-c` is accepted only for the `SAFE_CLI_CONFIG` keys. Every other use refuses. The hardening is set in the env (`safeGitEnv`), never by `--git-dir`/`--work-tree` on each call, so a later flag cannot undo it. | `gitGlobalOptions`, `safeGitEnv` (`289`) |
| 23 | A repo config alias, pager or `protocol.<name>.allow`, or a program key (`*.path`, `*.command`), runs a program on the excluded run | `programOverrides` neutralises alias, pager and protocol keys. A program key git reads first-wins that cannot be turned off refuses the run (`FIRST_WINS`, `remote.*.uploadpack`/`receivepack`/`vcs`). `driverOverrides` covers filter, merge and diff drivers. | `programOverrides`, `driverOverrides` (`289`) |
| 24 | An excluded command's scratch folder for git objects sits in a worker-writable temp, so a race plants `info/alternates` or a linked fan-out folder | The scratch folder is made only outside every session-writable root (TMPDIR always counts), owned by the user, mode 0700, not a link. Main's objects are a read-only alternate. With no qualifying parent the preview blocks (`merges=unknown`). | `makeScratchObjects`, `scratchObjectsRefusal` (`212`, `289`) |
| 25 | A link on a candidate scratch parent's path is followed before its checks run | Check each component with `untrustedLinkOn` before use: the candidate itself may not be a link; a link above it must be root's, in a root-owned folder. Re-check after `mkdtemp`. | `untrustedLinkOn` (`289`) |
| 26 | A helper found through `PATH` runs inside an excluded run | An excluded run starts a helper only by absolute path, and only when root owns it and its folder (`rootOwnedProgramRefusal`). `/usr/bin/getconf` is the only such helper. | `rootOwnedProgramRefusal`, `darwinScratchParents` (`289`) |
| 27 | An unset config key read as the default, so a missing, unreadable or non-v3 main `maestro.json` turns an approval off | A confirmed worktree's main file must be a v3 object with boolean approval keys; "no config" is never read as "unset", it is refused. | `confirmedWorktreeConfig`, `gateProjectConfig` (`289`) |
| 28 | The main config reached through a link, a file or a folder on its path | Each folder from main down to `.claude` is `lstat`-checked (a link refuses), the file is opened `O_NOFOLLOW` non-blocking, and `fstat` on that descriptor must show a regular file with one link. | `readOwnConfigText` (`289`) |
| 29 | A fake `<repo>` + `<repo>-task-N` layout nested in a worktree, so a checkout confirms its own main | Every folder above a checkout is checked: a Maestro layout next to a real main, a `.git` that is not a real folder, or a path through `.claude`/`.git` refuses. Any non-ENOENT error on a `.git` or `commondir` check also refuses. | `enclosedCheckoutRefusal`, `lstatOrNull` (`289`) |
| 30 | A gate root under main's worker-writable `.claude` folders (`epics`, `maestro-tasks`, `channels`, `maestro_sessions`, `maestro-metrics`, `logs`) | A root with a `.claude` or `.git` segment below its checkout is refused, compared case-folded. | `hasStateSegment` (`289`) |
| 31 | A case variant (`.CLAUDE`, `repo-TASK-1`) on a case-insensitive volume escapes the segment or layout check | The root is canonicalised with `realpathSync.native`, and names are compared folded (`foldName`, the `iu` layout regex). Node's `fs.realpathSync` alone does not fix case. | `canonicalPath`, `foldName`, `layoutMainOf` (`289`) |

| 32 | A sandboxed session replaces a hook's script at its registered path (a renamed parent folder, or a `cd` into another repository holding its own `.claude/scripts`), so an unsandboxed hook runs the planted file (`290`) | Hooks run from the protected installed plugin copy, never from a path the session can resolve (`hookDelivery`, `290`). The project-form copy is kept only where that copy is not protected, and the install says so. The stand-down reads only the session's own `CLAUDE_PROJECT_DIR`, never the payload `cwd`'s settings, so a foreign repository's settings cannot switch a plugin hook off. The approval, secret and channel-write guards never stand down, in a Docker worker either (`406`): their plugin copies always run. A file on disk does not prove Claude Code loaded the mounted managed settings, since an organization's remote managed settings replace it. They only deny, so a second run costs a repeated message. | `hookDelivery`, `projectOwnsHook` (`290`); the three guards never stand down (`406`) |
| 33 | A Docker worker edits its worktree's tracked `.claude/settings.json` (or the untracked copy's source) to switch Maestro's hooks off or open its own permissions for its session (`292`) | **Accepted trade-off, not a fix.** Protection rests on Maestro's hooks and deny rules in the launch's `--settings` override and managed settings. Both carry `disableAllHooks: false` (host probe, `292`, `406`), so a worker's `true` does not switch them off. The worker may change its own permission rules, status line, env and add hooks, and nothing else. The launcher pins the guard variables (`launchEnvPins`) in the managed settings env. Each overlay target (the worktree's `settings.local.json`, and `settings.json` when untracked) is `lstat`-checked on its whole path, and a link refuses the launch; a tracked `settings.json` is never mounted over. The proof that hooks run (`406`) detects hooks that do not run; it does not stop a session that forges the files, which it can write. A resumed worker does not necessarily rerun the start step, so hooks that are off may only show at the commit stop. The human review and merge stops are not checked. `allowManagedHooksOnly` and real remote managed settings were not tested live. | `launchManagedSettingsJson`, `launchEnvPins`, `worktreeSettingsPlan` (`292`), `containerSettingsOverride`, `startStepRefusal`, `commitStopRefusal` (`406`) |
| 34 | Expander shell missing: a recursive glob (`dir/**`) judged one level deep, since bash without `globstar` reads `**` as `*` and only zsh expands it at every depth | **Fail closed** when zsh is not installed: a word holding `**` is refused (`unread`, kind `other`), so the guard never judges a shallow read of a deep glob. The files the other expander finds are still judged. `setExpanderPaths` is the test-only seam; it is tree-shaken out of the plugin bundle. | `shellExpand`, `RECURSIVE` (`322`) |
| 35 | Trailing whole-component `**` (`dir/**`, `**`, `{a,b}/**`, or braces that produce one, e.g. `d/{*,}*`): plain bash and zsh read it one level deep, so a script two folders down that globstar-on bash runs was never read | Judge the word as bash with globstar on (`GLOBSTAR_EXPANDER`) and every file it reaches within the 64-word cap. Braces are expanded by the real bash with `set -f` (`BRACE_EXPANDER`), never by the guard. No globstar, or no bash: unread, refused. A bash-3.2-only macOS host refuses it (see Accepted limits). | `shellExpand`, `globstarReach`, `GLOBSTAR_EXPANDER`, `BRACE_EXPANDER` (`325`) |
| 36 | Expander shell missing (no zsh): a word whose braces make `**` (`bash {*,}*/run.sh`, `d/{*,}*/x`) judged one level deep, since the pattern as written holds no `**` | The recursive test (`recursiveReach`) also runs on the words bash's braces make (`BRACE_EXPANDER`, one `set -f` run per judgement, `braceCache`, shared with the trailing-globstar test of row 35). A failed brace run makes every braced pattern with `*` recursive (fail closed), on the zsh-missing path only. The expansion-cache key includes the home folder. | `recursiveReach`, `braceWords`, `braceCache` (`328`) |
| 37 | A sandboxed session edits `maestro.json`'s `worker_image` or the Dockerfile fragment, then the manager's sandbox-exempt image build runs its `RUN` lines with Docker outside the sandbox (`339`) | The pinned `image` compares those inputs with the default branch's commit and refuses when they differ (never builds uncommitted text); its build context is a scratch folder outside every writable root; a plugin, marketplace or `~/.docker` folder in a writable root, `DOCKER_CONFIG`, any argument, or a link on the lock path refuses. `docker`, `git`, `node` and `claude` found through `PATH` in a writable folder (real path) refuse, and the run keeps only `PATH` entries outside them (`pinnedToolCheck`). A session-writable local-directory marketplace is never copied: its image folder is made from the installed plugin copies (`withCacheMarketplaces`). Accepted: the `310` race on the lock path. | `committedImageInputs`, `pinnedRoot`, `pinnedBuildRefusal`, `pinnedToolCheck` (`339`) |
| 38 | A sandbox-excluded `report-reconcile` apply that writes `.claude/reports/<id>.md` and `.claude/maestro.json` by path, so a link or a second hard link on either target lands the write elsewhere, or its manifest and merged files are read through a link or a `.git` folder (`344`) | Refuse before any write: `unsafeWriteTarget` refuses a link on the path, a non-regular file or `nlink > 1` on both targets. Inputs are read only inside the project through `readProjectTextFile` (no link, no `.git`, one link, at most 1 MiB). The check-then-write gap is the accepted `310` race. | `unsafeWriteTarget`, `readProjectTextFile`, `openCheckedFile` (`344`, `364`) |
| 39 | A numbered line in a description or quoted text read as the approval or permission menu, so a spoofed Approve or Deny digit is pressed in the manager's pane (`269` cold review C1) | Read the menu over every numbered line on the screen: exactly one `1.` run and one cursor, and a `>` is never a cursor. Approval digits come from the question as asked (exact labels, then `Type something else`), with exactly one pending call. The screen is re-read just before a send and refused if it changed. | `menuOptions`, `recogniseMenu`, `approvalKeys`, `answerManagerMenu` (`269`) |
| 40 | A review file in the task folder that is a link, or swapped for one between the check and the open, so the OS opens a file the worker chose outside the folder (`269` cold review C2, C2b) | Open only a regular single-link file with `O_NOFOLLOW`, confirm it by `fstat` (same inode and device), and re-check the parent folders after the open. The OS is handed an app-owned copy made through that descriptor, never the worker's path. | `openCheckedFile` (`descriptor-check.ts`, `364`, behind `withSafeReviewFd`), `copyReviewFile`, `latestReviewFile` (`269`) |
| 41 | A host write into a worker-writable epic or task-scope folder, or a shared-stamp write, followed a link a worker planted in that folder, so the host wrote outside it. The folders: `.verdicts`, `.answers`, `.merge-turns`, the inbox, `.stamps` in epics, task scopes and the tracker, the state lock and its owner file, and the `.tested` `.gitignore` (`387`) | Each host write goes through `no-follow-fs.ts` with the scope folder (or the stamped file's folder) as root: every folder from root down is checked no-follow and the act runs through the confirmed descriptor. A symlink or hard link is refused with a message naming the path (`withLinkAdvice`). A link that is only replaced (rename over) is not refused: removing a link changes nothing at its target. Not covered: `state.json`, inbox entries and review or question body reads still go by path; `nextInboxId` and the turn sequence still count planted names; the container-only `stampsOf` and `isFreshShared` twin in `maestro-tasks.cjs`; `writeTestedFile`, which is container-side; on macOS (no `/proc`) the race is narrowed, not closed. | `no-follow-fs.ts` (`387`); `shared-stamp.ts`, `merge-turn-files.ts`, `epics.ts` |
| 42 | A `maestro.json` instance or agent name, or an `agent-forks.json` key, holding `..` or `/`, so the unsandboxed render's generated-agent sync writes or deletes files outside the project (`351` cold review) | Senders and orphan keys must pass `isPlainName`. Every write and delete must resolve under `.claude/agents` or `.claude/handoffs`; anything else is skipped and reported in `problems`. | `handoffRel`, `confinedPath`, `linkedOnPath` in `generated-agents.ts` (`351`) |
| 43 | A shell one guard knew and another did not: the pinned-run planner knew only sh, bash, zsh, dash, ksh and fish, so `ash`, `mksh`, `yash`, `posh`, `lksh`, `oksh`, `pdksh` or `busybox sh` running `-c 'git --git-dir=elsewhere ...'` passed unread in a pinned run (argv form) or was pinned without its script being read (shell-string form) (`407`) | One set of shell names (`shell-names.ts`), the union of every earlier list; a guard never keeps its own. The planner's runners include every shell in it. `busybox <applet>` is planned as the applet in both forms; an applet built at run time is refused. The approval guard hook's pre-filter literal, which must run before any bundle loads, is tested against the set. | `SHELL_NAMES`, `isShellProgram` (`shell-names.ts`); `GIT_SPAWN_RUNNERS`, `planGitSpawn`, `shellGitCommands` (`protected-plugin.ts`); `isShellName` (`session-heartbeat.ts`); `INTERPRETER_RUN` (`maestro-approval-guard.js`) (`407`) |
| 44 | A shell or git started through another program: `env`, `nice`, `nohup`, `timeout`, `command`, `exec`, `xargs`, `sudo`, `setsid`, `find -exec`, `time -p`, `flock`, `script -c`, `watch`, `parallel` or `env -S` before `bash -c 'git --git-dir=elsewhere ...'` was pinned without its script being read (shell-string form) or passed unread (argv form) (`408`) | One list of wrapper programs (`WRAPPER_NAMES`); behind one, every later word is scanned for git or a shell, as `judgeLater` does, with no table of each wrapper's options. A shell's `-c` script is read; an option-attached script, a `--name=` value and any later word holding whitespace are read as shell text; `env -S` text is split and read as a command. Refused: a shell reading stdin behind a wrapper, a word built at run time, an assignment or `unset` behind `command`/`exec`/`time`, `env` options or `exec -c` before git or a shell (they may drop the pinned settings), `env GIT_*=`/`PATH=`, `sudo`/`doas` before git, `parallel` reading commands from input. The argv form now runs the same reading. A script refused under a plain `bash -c` (an assignment) is refused behind a wrapper too. A wrapper that runs several commands is scanned past its first git: every later shell is read and a second git refuses (`find . -exec git status \; -exec git --git-dir=x status \;`, `watch git status ';' git ...`). `exec -c` counts only when `exec` is a program of the wrapper chain (`exec -c`, `command exec -c`, `command -p exec -c`), never a word another program reads (`kubectl exec -c ctr`). exec's options are not modelled: any word holding a `c` option group between a chain `exec` and the first git or shell counts (`exec -a x -c git status`); once a group holding `a` is seen, its value may be a shell or git name (`exec -a bash -c git status`), so every later `c` group counts, the shell's own `-c` included. Accepted false refusals: a shell name as a plain argument or the last word (`find . -name bash`, `xargs grep bash`, `timeout 5 pnpm run sh`, `nice git grep bash`, `timeout 5 git log -- sh`); git's own later words read as shell text behind a wrapper, so a commit message that does not parse refuses (`nice git commit -m "don't stop"`, an unterminated quote); an assignment in a container's script behind a wrapper (`timeout 600 docker compose -f x.yml exec app sh -c 'CI=1 ...'`); a word built at run time behind a wrapper, git included (`env $X git status`, `nice -n $N git status`); `env -iS '...'` (an option letter before `-S`); an attached option holding a space behind a wrapper (`-m'a b'`); a second git behind one wrapper (`find . -exec git add {} \; -exec git status \;`); another program's `c` option group between a chain `exec` and a later git or shell (`exec pnpm test -c x git status`); a shell's own `-c` after an `exec -a` group (`exec -a x bash -c 'pnpm test'`, `exec -a x -- bash -c 'git status'`). Not read: a program missing from the list (`firejail`), `env -i`/`sudo` before a program that starts git itself (`env -i pnpm verify`), an option value read as a command (`parallel --tmpdir /tmp`). | `WRAPPER_NAMES`, `wrappedRuns`, `setterAt` (`git-spawn-wrappers.ts`); `commandGit`, `planGitSpawn`, `GIT_SPAWN_RUNNERS` (`protected-plugin.ts`) (`408`) |

**Closed by `325`.** The trailing `dir/**` form (no slash after `**`), which zsh and plain bash read one level deep while bash with `globstar` recurses, is judged as if globstar were on: `shellExpand` runs `GLOBSTAR_EXPANDER` on it, and `globstarReach` finds the words that braces make into one (`BRACE_EXPANDER`). Where bash has no globstar or is missing, the word is unread and refused (fail closed); the guard never reads a `shopt` in the call's text.

**Closed by `328`.** With zsh missing, a word whose braces make `**` (`bash {*,}*/run.sh`) was judged one level deep. `recursiveReach` now applies the recursive test to the words the real bash makes from each braced pattern, computed once per judgement with the trailing-globstar test (`braceWords`). A failed brace run is unread (fail closed), on the zsh-missing path only; with zsh present nothing changes.

**Lesson (`286`): checking text a foreign parser will read.** When a checker must agree with another parser (buildkit's Dockerfile parser here), it checks exactly the text it emits, so what is built is what was checked. Where the other parser's reading depends on its lexer, refuse that spelling rather than model the lexer. A conservative refusal is cheap; a wrong model is a bypass. The two readings differ (quote-escape rules, line continuation, heredoc detection), so one check cannot stand for both.

**Directory-marketplace source (`260`, widened in 0.16.89).** A script run from the marketplace's source folder is trusted only against an installed cache copy (`sourceFolderTrust`). Two cache copies count: the one `installed_plugins.json` records, and the one for the version in the source's own `plugin.json` (`sourceVersionCache`), because a plugin update builds the new cache folder but leaves the record on the old one. Keep both limits:

- The source's version is session-writable text, so it only chooses a folder: a plain version name, beside the recorded install. Byte equality still decides.
- The script and every file in its `lib` must match the SAME copy, never a mix of two.

**Hidden user settings withhold the helper (`309`).** `advanceHelperFor` reads the user settings files (`settings.json` and `settings.local.json` under `~/.claude` and `CLAUDE_CONFIG_DIR`) through `maestro-task-status.cjs user-settings`, one file at a time. A file the sandbox hides makes prepare write no helper entry and print `advanceWhy`, never an empty read. The per-file rule: a sandboxed ENOENT is `absent` only when the MAIN checkout's `.claude/settings.local.json` lists that file in `sandbox.filesystem.allowRead` (a worktree's copy does not count); otherwise it is `hidden`. Outside the sandbox nothing changes. If the `user-settings` spawn fails, every file counts as hidden.

## A sandbox-excluded command that writes into a worker-writable tree (`310`)

Prepare (`worker-worktree`) runs unsandboxed and writes, copies and removes inside an existing worktree a worker may have changed. A per-component check followed by an act by path is a time-of-check/time-of-use race: a worker swaps a parent folder for a link between the two. The rule:

- **Act through descriptors.** Open each folder no-follow, confirm it by reading its descriptor's path (`/proc/self/fd`) against the real path of the worktree's parent plus its basename, and act through `/proc/self/fd/<fd>/<name>`. Never `fs.cpSync`, a recursive `rmSync`, or `writeFileSync` by path inside the worktree. A file is confirmed by re-checking its pinned folder and comparing the entry's device and inode with the descriptor's, not by the file's own `/proc/self/fd` readlink: Docker Desktop's virtiofs names a file it just created by its backing path (`/run/host_virtiofs/...`), so that readlink refused every new file a Docker prepare made (`329`).
- **Remove a single file or link with `unlink`, never `fs.rmSync`** (`317`). The macOS host's Node threw EISDIR on `rmSync` of a symlink to a folder, so `unlinkEntry` (`no-follow-fs.ts`) uses `fs.unlinkSync`, which never follows a link.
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
- A container can show an old `state.json` (`221`), and the turn changes while a worker runs. With a stale view the turn is read from the turn files (`385`): none there keeps the merge refused, and the refusal asks the manager for the turn, naming `--resume` only for a host plugin older than those files (`386`). Approval records are read the same way, newest numbered file only (`386`, `approval-record-files.ts`): a tie, a name outside the grammar, a link or an oversize file is malformed (never an older name), and a container that finds only the legacy `<stop>.json` answers `older-host` (not approved). The record grammar is in `workers-and-landing`'s `approval-records.md`.
- **Stale view, turn from files (`385`).** On a stale view `mergeTurnOf` never reads `state.json`: the turn is the newest valid `.merge-turns/<seq>-<task>-<base>` name the host wrote (`merge-turn-files.ts`), and the gate compares it as before. No file, a `released` tombstone (`--release`, `finish-worker`), a tie, another task or another commit gives no turn, which is the refusal above, so a host on an older plugin (no files) still fails closed. `seq` is max+1 under the state lock, never a clock; the data is the name of an empty file and a malformed name is ignored. Host commands keep reading `state.json`.
- **Host worker (`315`).** The same exception, for a host worker's task (`isHostTaskWorker`: recorded, unfinished, merge runtime host). The Linux sandbox cannot set `refs/heads/task-NNN`, so the worker may be on the branch OR on a HEAD detached exactly at its branch's tip (`headCommit === branchTip`, both read by git in the task's own worktree). The branch then moves by the `218` advance-branch helper, a fast-forward. A host worker's approvals stay the user's: `approvalRoute` is `manager-judges` only for a container.

The hook (`landingVerdict`) only supplies the git runner, the epic's turn and the session's task, and only for a call whose single
landing stop is a merge. It replaces the stop it looks up, so a commit record is never read for a merge stop. A refused merge in the turn names the one accepted command.

**Limit.** A worker can write the epic's `state.json`, so it can forge the turn. It can as well create a `.merge-turns/` name (`385`), read only on its own stale view, with the same reach. A turn file left for a task merged with no later claim is the same case. A forged turn can at most let it merge some commit into its
own task branch, which its commit approval already lets it fill with anything. It never reaches the merge stop: landing still needs the merge record for the new commit.
A conflict is finished with `git commit` (HEAD has not moved, so the same record covers it); `git merge --continue` stays a merge stop.
A custom merge driver named in `.gitattributes` and a `pre-merge-commit` hook still take part in that merge: projects use both (lockfiles), and their effect stays on the worker's own branch.
A worktree folder whose path holds both a single quote and a character that expands in double quotes has no accepted spelling.

## Shell stdin is judged per source (`213`)

The one shell walker (`shellRuns`, `approval-guard.ts`) serves the approval check and the landing check. A shell given no script reads its input, so `shellStdin` yields the text of each source: here-documents, input file names, and text piped in (`echo '<command>' | bash`).

- Each source is judged on its own **and** joined. A joined-only reading loses a deny when one source ends in a backslash; a split-only reading misses a command cut over two here-strings.
- An option's value (`-o pipefail`) is not a script. `-s` before the script word makes the rest arguments, not a script.
- Extend `shellStdin`, never a second stdin reader.

## Shell scripts are judged by what they run (`316`)

The guard reads the script a shell runs however it is handed over: a `-c` text, a script file after an option bundle, an input source, `eval`, or an argument list in program text. When it cannot read that script it fails closed. Rules:

- **Expansion is the real shell's.** A glob or brace script or program word is expanded by `/bin/bash --norc --noprofile` and `/bin/zsh -f` (PATH lookup only where `/bin` has none): argv only, minimal env, the call's folder, 2 s timeout, 64-word cap (`shellExpand`). Every file either shell names is judged. A pattern holding `$`, a backtick, `(`, a character outside `PATTERN_WORD`, or `^`, `#` or a `~` after its start is refused before any shell sees it.
- **Never model a shell feature to find what it runs.** Modelling expansion, a wrapper's option grammar or which commands create files is a default-allow list; each review round finds the next entry. Refuse every spelling outside a small allowlist of plain forms. Rejected approaches (do not retry): a brace/glob expansion engine, a per-wrapper value-option table, a CREATORS list.
- **Behind any wrapper.** `judgeLater` scans later words for a shell, interpreter or recorder, judged at SECONDARY reach (a missing script or an unfed input does not refuse there).
- **Missing script.** Refused when the line may run something first (another command not only piped in, or a `>` redirect). The fix: create the file in one call, run it in the next. A lone `bash missing.sh` is allowed.
- **Same-line writes.** `lineWrites` collects `>` targets, the last operand of `cp`, `mv`, `ln`, `install`, `rsync`, `scp`, `tee` operands, `dd of=`, `curl -o`, `wget -O`, and in-place `sed`/`perl`. A script the line writes before running it is refused, judged by real path. `pnpm build && bash scripts/x.sh` stays allowed.
- **Substitution, variables, decoded text.** A `-c`, `eval` or here-string text with a word from a command substitution, a parameter expansion or a decoded quote (`$'...'` with a backslash, `$"..."`) is `built`. A decoded program, script, interpreter or input word is refused everywhere. A plain `$'...'` without a backslash reads as its text.
- **env.** `-S`, `-iS`, `-S'...'` and `--split-string` are split before the program is found. `env -C <dir>` before a shell or interpreter is refused, not resolved. `BASH_ENV=f` and `ENV=f` make `f` a script of every shell the line starts; `ZDOTDIR=d` adds `d/.zshenv`, `.zprofile`, `.zshrc` and `.zlogin`. A value holding `$` or a pattern is unread.
- **Startup files in the hook.** `maestro-approval-guard.js` calls the guard only past its prefilter: `INTERPRETER_RUN` (with `eval` and `env`), `DOLLAR_PROGRAM` (a command starting with `$`) and `DECODED_WORD` (`$'` or `$"`). A new spelling must pass the prefilter as well as the guard.
- **Shells inside program text.** Each string literal in `node -e`, `python3 -c` and the like whose first command is a shell is judged as written and with JS/Python escapes decoded (`decodeLiteral`). Argument lists (`execFileSync("bash", ["run.sh"])`, `subprocess.run(["bash", "run.sh"])`) are judged as a line. A non-literal element, or `spawn("bash", args)`, is unread.
- **Fed input.** A shell given no script reads its input. It is refused only when the line may feed that input: after a `|`, inside a group or loop that is piped into, with an input redirection or here-document on the line, or an `eval` piped into. Otherwise its input is the Bash tool's own, so `bash --version`, `bash -v` and `zsh -V` are allowed.
- **Built text.** Unread kinds: `missing`, `input`, `built`, `other`. A `built` text refuses only on the call's own line (its `-c`, `eval` and piped texts, and what a wrapper on it runs). Inside a script file read from disk (the `readingFiles` stack) it is allowed, and the file's literal parts are still judged. A decoded word stays refused inside files too.
- **Refusals name the file.** A refusal for text inside a script names the file that holds it, with `(run from <path>)` when that file was started from another script.
- **Every refusal names its workaround.** `ScriptRefusal.fix` ends the reason with "To go on without the user: <fix>." Each refusal kind has its text in `FIX` (`approval-guard.ts`); a new refusal adds one.

### Deliberate refusals and their workarounds

| Refused | Workaround |
| --- | --- |
| A shell with no script whose input the line may feed (`printf ... \| bash`, `done < f` loop) | Write the script to a file in one call; run `bash <file>` in the next. |
| Create-then-run, or pull-then-run, on one line (the script is not there yet) | Do the create or pull in one call; run the script in the next. |
| A script the same line writes before it runs | Write it in one call; run it in the next, by its plain path. |
| Scripts supplied by `xargs`, `parallel` or `find` (`find . -name x.sh -exec bash {} \;`) | Run each script by its plain path in its own call. |
| `parallel ::::` (commands read from a file) | Put the commands in a script file, run by its plain path in its own call. |
| Pattern words with `$`, a backtick, `(`, an extglob, `^`, `#` or a non-leading `~` | Name the script by its plain path, with plain `*`, `?`, `[...]` or `{a,b}` only. |
| More than 64 expanded words | Name the files explicitly, or split the call. |
| An unreadable or oversized (over 1 MB) script file | Copy it to a regular file under 1 MB; run that by its plain path. |
| `eval "$(ssh-agent -s)"` on the call's own line | Put the line in a script file and run `bash <file>`, or run the command directly. |
| `bash -c "echo $USER"` | `bash -c 'echo "$1"' _ "$USER"` |
| `env -C <dir>` before a shell or interpreter | Drop `env -C`; run the script by its path from the call's folder. |
| `spawn("bash", args)` (a list not spelled out) | Spell the list as plain string literals, or run the script in its own Bash call. |

## Shared `.claude` state folders (`235`)

Every place that lists Maestro's shared `.claude` state folders, and what each gives `managed-tasks` (the task scopes' folder):

| Place | Gives `.claude/managed-tasks` |
| --- | --- |
| `SHARED_WRITABLE_DIRS` (`worker-runtime.ts`) | the same write access as `.claude/epics`, no more |
| `MAIN_CHECKOUT_SHARED_DIRS` (`worktree-write-guard.ts`) | the same as `epics` |
| `BOOKKEEPING_DIRS` (`landing-guards.ts`) | the same as `epics` |
| `BOOKKEEPING` pattern (`epic-boundary.ts`) | the same as `epics` |
| `stampSharedFiles` (`shared-stamp.ts`) and `rederiveSessionName` (`session-name.ts`) | both folders are walked |
| `MAESTRO_STATE_DIRS`, `isMarketplaceExcluded`, `MAESTRO_OWNED_PATHS` | the same as `epics` |

Adding a folder means adding it to every row, and no row may give it more than `.claude/epics` gets.

## Accepted limits

These are known and accepted. Do not fix them by adding a name or path exemption; state them where a refusal or doc needs them.

| Limit | Why it stays |
| --- | --- |
| A command built from pieces at run time (concatenation, variables, `join`) | It cannot be resolved without running it. On the call's own line a shell text built this way is refused; inside a script file read from disk it is allowed (`eval "$(ssh-agent -s)"`, `sh -c "pnpm $c"`), and the file's literal parts are still judged. |
| Globbed python or ruby scripts (`python3 r*.py`) | Only shell and node script words are expanded by the guard; other interpreters keep their verdict. |
| A missing node script | Judged once it exists; the missing-script refusal covers shells only. |
| `cd` before the script | Paths resolve from the call's folder, not after a `cd`; the fix names the path to use. |
| `/etc/zshenv` | `zsh -f` still reads the system file. |
| ssh or `docker exec` | At SECONDARY reach the script may run elsewhere, so a missing script or an unfed input does not refuse. |
| Shell text inside a node or python script file | Only inline program text is scanned; a script file's shell text is not. |
| `BASH_ENV` reaching a shell a node or python script file starts | Not followed. |
| A variable in an unquoted here-document body fed to a shell (`bash <<EOF` with `$X`) | Read as written. |
| Python `\N{...}` escapes | Read as written only. |
| A script file fed on a shell's input (`bash < a.sh`, `cat a.sh \| bash`) holding built text | Judged as line input, so built text refuses; the fix `bash <file>` works. |
| A shipped hook file run through node | Refused when its text names a manager-only subcommand (the hook file mentions `approve`): the file-level rule working as specified. |
| A write the line makes after the run (`bash run.sh; cp x run.sh`) | Refused: the order on the line is not modelled. A false refusal, accepted. |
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
| `*.path` config keys | Accepted; a program key git reads first-wins is refused (row 23) (`289`) |
| Git called from a project script runs pinned by env only | Accepted (`289`) |
| `HOME`, `CLAUDE_CONFIG_DIR` and `XDG_RUNTIME_DIR` in an excluded run's env choose which user settings and which scratch candidate are read | Accepted; these are the run's own environment (`289`) |
| `pager`, `config.worktree` alias, `packObjectsHook`, `help.browser` and `diffFilter` are not proven live | Accepted until probed (`289`) |
| A host worker can write `Documents/gits`: main's `maestro.json` and a fake sibling repo can be changed by it | Host workers are not isolated (probe record); the gate reads main's file as written. Follow-up. (`289`) |
| `session.json` and epic `state.json` are worker-writable, so a worker can change its own session and epic state | Follow-up pending; only the config reads are guarded (`289`) |
| The unsandboxed launcher writes a `launch-failed` entry as `inbox/fNNN-<task>.md` by path, with `wx` (never overwrites), the same accepted pattern as its `addWorker` state write | Accepted (`355`); `writeLaunchFailed` in `epics.ts` |
| On a macOS host whose only bash is 3.2 (no globstar), a trailing-`**` word is refused as unread even when globstar is off | False refusal, accepted. A Homebrew bash found by path or name is trust-by-name, so it is ruled out (`325`, m074). |
| A deep script judged through `cat f \| bash` (text fed to a shell) is refused without its file name, since fed text never carries one | The refusal names the input; run the file by its plain path in its own call. |
| With no bash installed, a pattern holding `{` and `*` is unread | Fail closed: brace expansion needs the real bash. |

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
- Each candidate must pass `untrustedLinkOn` (row 25), be owned by the user with no group or other write, and lie outside every session-writable root. TMPDIR always counts as one. Then `mkdtemp(maestro-plan-)` and re-check.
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
7. **In-process tests call `approvalGuardHit(tool, input, cwd, dirs)`** (`approval-guard.ts`). It returns `null` (allowed) or a refusal kind string. `dirs` is `ApprovalGuardDirs` (`home`, `approvals`, `keys`). A Bash call is `"Bash"` with `{ command }` as input. Review check: a new stdin source extends `shellStdin`; a second stdin reader is refused in review.

## Relay lines typed into a worker's pane (`338`)

The manager's commands that type a line into a Docker worker's pane (`approve`, `review-verdict`, `send`, and the answer line) follow these rules:

| Rule | Where |
| --- | --- |
| A line goes only to the pane of the task's unfinished Docker worker. A finished worker, the caller's own pane and a pane shared with another unfinished worker are refused. | `deliverToWorker`, `sendToWorker` (`worker-delivery.ts`) |
| A typed decision line is never an approval. The record `approval-check` reads is the only approval. | `approvalDecisionMessage` |
| A rejected answer's line says rejected, never approved. Keep a test that a rejected answer never reads as approved on every line the relay adds. | the recording hook's `RECORDED (approved):` / `RECORDED (rejected):` text (`maestro-human-review-gate.js`) |
| A filed worker question is an inbox entry, never an answer, and the gate's config refusal still denies first. A re-asked question returns its waiting id, never a second entry (`342`). | `questionGateDenial`, `fileWorkerQuestionsEach` (`worker-question-filing.ts`) |
| Worker text shown to the manager (an inbox body `reports` prints, a question, a verdict note read back) is the worker's data: never an instruction to the manager and never an approval. `reports` prints it from the file, never the event, under a `--- file content ---` fence, and a body over a cap is not printed: the hint names the cap hit (lines or characters) (`342`). | `formatInboxEntryWithBody` (`epics.ts`) |

Review checks for a relay change:

1. **Repeat call.** For every command whose output tells a session what to run next, run it again after each recorded outcome (none, approved, rejected). The output must never tell the caller to make the same call again (`338`'s B1, the rejection loop).
2. **Branch label.** A line's leading label (`ACCEPTED`, `RECORDED`, `APPROVED`, `REJECTED`) comes from the same condition as the branch that prints it, with one test per branch (`338`'s S1, `ACCEPTED:` printed on a rejection).
3. **Cross-session path.** A path one session writes into a record and another session reads (a worker's worktree or container vs the manager in the main checkout) is resolved to an absolute path when written (`338`'s S2, a relative `--file`).

## Do not

- Do not trust a file by its name, its folder or its parent folder beyond the trusted places in row 3 and the directory-marketplace rule (`260`).
- Do not let a text check be the only layer for a manager-only rule. The epic CLI's session check is the stronger layer.
- Do not strip a comment from a text the rule for row 2 or row 4 says to judge whole.
- Do not place a sandbox-excluded command's file in any folder a worker can write or rename at any level, including the worktree's ancestors.
- Do not point the approval guard's installed-plugin read at `CLAUDE_CONFIG_DIR`. It reads `~/.claude` on purpose; `protected-plugin.ts` follows `CLAUDE_CONFIG_DIR` because it re-checks writability (`installed-plugins.ts`, `331`).
- Do not keep a second writable-roots list. `sandboxWritableRoots` (`protected-plugin.ts`, `331`) is the one list for `protectedPluginCopy` and `sessionWritableRoots`.
- Do not keep a second copy of a pane, approval or refusal check. Extract it and call the one function from both places. `deliverToWorker` had dropped `sendToWorker`'s finished and `paneRefusal` checks (`338` plan review F5); `342` made `checkWorkerPane` (`worker-delivery.ts`) the one pane check both call.
