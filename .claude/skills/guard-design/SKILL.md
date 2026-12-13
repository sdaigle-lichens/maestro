---
name: guard-design
description: "Rules and bypass catalogue for changing a Maestro guard: approval-guard.ts, repl-code.ts and the channel-write guard. Fail closed from the first design, judge by effect and target path, trust nothing by name or location. Use when editing approval-guard.ts, repl-code.ts, core/channel-write-guard.ts, or any PreToolUse guard that judges shell, REPL or file text, or when a guard allows or refuses something it should not."
metadata:
  type: concept-skill
  version: "1.0"
  last-update: d177e2217e8334b71f87b43ceea1cae896540c62
---

# Guard design

Read this before changing a Maestro permission guard: the approval guard (`apps/maestro/src/core/approval-guard.ts`),
its merge-turn exception (`apps/maestro/src/core/merge-turn-gate.ts`), the REPL judge (`apps/maestro/src/core/repl-code.ts`) and the channel-write guard (`apps/maestro/src/core/channel-write-guard.ts`,
with `worktree-write-guard.ts`). The hooks that run them are in `.claude/skills/maestro-architecture/sub-concepts/hooks.md`.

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
| 1 | A lookalike of the epic CLI, trusted by its file name | A shipped script counts as the plugin's own only when its bytes equal a trusted copy AND it sits in a trusted place. The name is never enough. | `isRealShippedScript`, `sourceScriptFolders` (task 260) |
| 2 | Comment markers inside string literals fool the comment stripping | Strip only comments that are certainly comments, per language. A text with a template literal, triple-quoted string, heredoc or backslash-continued line is not stripped at all. | `withoutComments` |
| 3 | A copy of the CLI trusted from an ancestor folder | Trusted places are the guard's own folder, its parent, its `lib` sibling and the installed plugin's scripts folder. Never a folder further up: the project root is writable. | `realScriptPlaces` |
| 4 | A line comment ended by a lone carriage return, U+2028 or U+2029 | Those end a JS or Python line comment, but the line regexes see only the newline. A text containing any of them is judged whole, never stripped. | `withoutComments` |
| 5 | Blanking stored text (a commit message, PR body) hides a name the shell would still read as an end-of-options `--`, or a message flag spelled differently from its meaning (`-Fm` is a file flag) | Blank only behind an allowlist of plain words; any word the shell could read as `--` (quoted, escaped, `$'..'`, braces, variable) stops the blanking. Blank only the stored text, never the command around it. A flag cluster counts as a message flag by meaning, not by spelling. | `maestro-secret-guard.js` stored-text blanking, `PLAIN_WORD` (`240`) |
| 6 | A worktree's `.git` file repointed at another worktree's admin folder, so a sandbox-excluded helper acts on the wrong branch | Find the admin folder by its `gitdir` back-pointer and commondir, never by the `.git` file's path alone. Run every git call with explicit `--git-dir`/`--work-tree`. The helper's identity comes only from the exact command text (task number, worktree real path), never from cwd, env or extra argv. | `advance-branch` (task 218) |
| 7 | A worker renames an ancestor folder of the excluded helper (`<wt>/.claude`, or any writable parent), plants its own script at the excluded path and has it run outside the sandbox | A sandbox-excluded command must name a file where no worker can write or rename at ANY level: the installed plugin, never the worktree. A read-only bind does not stop a rename of the parent. Prepare grants the exclusion only when no worker-writable root holds the file (the working folder, temp folders, `allowWrite` and `additionalDirectories` from every settings source, the worktrees' parent). | `advanceHelperFor` (task 218); found by a host probe under bwrap |

## The one merge judged as a commit stop (`297`)

The landing gate asks for a merge record for every `git merge`, with one exception: a Docker worker, in its merge
turn, merging the handed default-branch commit into its own task branch. That step makes a commit on the task branch, so it needs the
commit record for the branch's current commit. The rule is `apps/maestro/src/core/merge-turn-gate.ts`, in two pure halves:

- `parseHandedMerge` matches the raw command text: one Bash call holding only `git -C <absolute folder> merge <full commit id>`, with at
  most `--no-ff` and `--no-edit`. It does not use `shell-commands.ts`, which leaves variables and globs as written and drops
  output redirections. `-C` is required, so the folder is judged from the text and not from a reported working directory.
- `decideHandedMerge` compares facts: container, the turn's task and commit, the folder against the task's own worktree (never the main checkout, by real path and by git directory), the branch HEAD is on,
  that git resolves the id to itself, no `refs/replace/` ref, and no git setting that changes a plain merge (`branch.<task>.mergeOptions`, `pull.twohead`, `merge.default`). A fact that cannot be read is null and never passes.
- A container can show an old `state.json` (`221`), and the turn changes while a worker runs. With a stale view a missing turn is not taken as final: the merge stays refused, and the refusal says to relaunch with `--resume` instead of asking for an approval.

The hook (`landingVerdict`) only supplies the git runner, the epic's turn and the session's task, and only for a call whose single
landing stop is a merge. It replaces the stop it looks up, so a commit record is never read for a merge stop. A refused merge in the turn names the one accepted command.

**Limit.** A worker can write the epic's `state.json`, so it can forge the turn. A forged turn can at most let it merge some commit into its
own task branch, which its commit approval already lets it fill with anything. It never reaches the merge stop: landing still needs the merge record for the new commit.
A conflict is finished with `git commit` (HEAD has not moved, so the same record covers it); `git merge --continue` stays a merge stop.
A custom merge driver named in `.gitattributes` and a `pre-merge-commit` hook still take part in that merge: projects use both (lockfiles), and their effect stays on the worker's own branch.
A worktree folder whose path holds both a single quote and a character that expands in double quotes has no accepted spelling.

## Accepted limits

These are known and accepted. Do not fix them by adding a name or path exemption; state them where a refusal or doc needs them.

| Limit | Why it stays |
| --- | --- |
| A command built from pieces at run time (concatenation, variables, `join`) | It cannot be resolved without running it. |
| Code a test runner executes without naming its file | The guard judges named files only. |
| A script run directly (`./run.sh`) rather than through an interpreter | The guard reads a file only when an interpreter runs it (node, bash, python and the like); a file executed directly is not read. |
| A path containing a dollar sign | The guard fails open for it (hooks.md lists it). |
| A shipped script is writable by the session, so it can change between check and run (task 260) | Only the installed cache is the reference, and the source folder is writable. |
| Writable folders are read from settings at prepare time only; `--add-dir` or `/add-dir` at launch or mid-session is not seen | Settings are the only grant source readable before launch. Prepare fails closed on what it can read. |
| The excluded helper's path names the plugin version, so a plugin update stops it until prepare runs again | Fail closed: nothing runs from a stale path. |
| A symlink swapped in after the helper's checks can take one fixed reflog line (macOS) | Git appends through a symlink, but the line is fixed text with a fixed identity, so nothing the worker wrote is logged. |

## Testing a guard change

1. **Adversarial review first, before any test is written.** Take each rule above and try to bypass the change with a new
   spelling, location or name. A reviewer who did not write the change does this.
2. **Build fixtures from pieces.** A test file that contains a protected string (a manager-only subcommand, a key path) is
   itself judged by the guard. Assemble the string at test time, e.g. `["epic", "approve"].join(" ")`.
3. **Add a real-hook spawn test.** Run the installed hook script as a child process with the JSON payload on stdin and assert
   its decision. Existing examples: `approval-guard-228-real-cli.test.ts` and `approval-guard-260-hook.test.ts` under `apps/maestro/test/core/`.
4. **One test per bypass row.** Each row in the table above gets a regression test that fails without its rule.
5. **A sandbox-excluded helper is tested like a guard.** It runs outside the sandbox, so its tests must cover a worker-writable `.git` file, a repointed admin back-pointer, a planted script at the excluded path, a renamed ancestor folder holding a planted script, and extra or differing arguments, each refused. Also assert that the grant is withheld when a worker-writable settings root holds the helper.
6. **A shipped-script change is a plugin change.** Trust is byte equality with the installed copy, so editing a shipped
   script needs the plugin version bump and a runtime refresh before it takes effect (`updating-maestro`).

## Do not

- Do not trust a file by its name, its folder or its parent folder beyond the trusted places in row 3.
- Do not let a text check be the only layer for a manager-only rule. The epic CLI's session check is the stronger layer.
- Do not strip a comment from a text the rule for row 2 or row 4 says to judge whole.
- Do not place a sandbox-excluded command's file in any folder a worker can write or rename at any level, including the worktree's ancestors.
