# Shell scripts are judged by what they run (`213`, `316`)

How `approval-guard.ts` reads the script a shell runs, however it is handed over: a `-c` text, a script file after an option bundle, an input source, `eval`, or an argument list in program text. When it cannot read that script it fails closed. The one shell walker (`shellRuns`) serves the approval check and the landing check.

## Bypasses closed here

| # | Bypass | Rule that closed it | Where |
| --- | --- | --- | --- |
| 10 | A shell given its script after an option bundle (`bash -eo file`, `bash -o pipefail file`), its file never read | Read the script file the shell runs, whatever options come before it. | `judgeScriptFile` (316) |
| 11 | A shell reading its script from stdin (`/dev/stdin`, bare `-s`, options from a variable, an unquoted echo-into-shell pipe) | Judge the text fed on each input source; a variable option word is unread. | `shellStdin` (316) |
| 12 | A script given by input redirection (`bash < file`), judged by the file's name only; a zsh pipeline read before a here-string | Judge the redirected file's contents, as for a file argument. | `shellStdin` (316) |
| 13 | A glob script word (`bash r*.sh`, `node {a,b}.js`) judged as a literal name, so a dirty file it names is never read | Expand the word with the real shell and judge every file it names; a word that cannot be expanded is refused. | `shellExpand` (316) |
| 14 | A script the same line writes before it runs (`cp x run.sh; bash run.sh`), or a missing script that an earlier command on the line would create | Same-line write targets (`lineWrites`) and a missing script on a line that runs something first both refuse. | `writtenOnLine`, `runsFirst` (316) |
| 15 | A shell behind an unknown wrapper (`flock /tmp/x -c 'bash run.sh'`, `doas bash run.sh`) | Scan every later word for a shell, interpreter or recorder. | `judgeLater` (316) |
| 16 | Startup files and env options: `BASH_ENV=f`, `ENV=f`, `ZDOTDIR=d`, `env -S 'bash run.sh'`, `--rcfile=f` | Each startup file is a script word of the shell it starts; `env -S` is split into words first. | `lineEnvFiles`, `envSplit` (316) |
| 17 | A shell text or argument list inside program text (`node -e "execSync('bash run.sh')"`, `execFileSync("bash", ["run.sh"])`), or a decoded escape (`\x62ash`) | Judge each string literal raw and decoded (`decodeLiteral`); judge an argument list as a line of words. | `judgeProgramShells`, `argumentLists` (316) |
| 18 | A shell text built by substitution or variable on the call's line (`bash -c "echo $X"`, `eval "$(...)"`, `printf "%s" "$X" \| bash`), or a variable program word (`$X run.sh`) | `built` refuses on the call's own line; a variable program word is judged as a shell at SECONDARY reach. | `builtText`, `judgeCommand` (316) |
| 34 | zsh missing: a recursive glob (`dir/**`) judged one level deep, since bash without `globstar` reads `**` as `*` and only zsh expands it at every depth | A word holding `**` is refused (`unread`, kind `other`). The files the other expander finds are still judged. `setExpanderPaths` is the test-only seam, tree-shaken out of the plugin bundle. | `shellExpand`, `RECURSIVE` (`322`) |
| 35 | Trailing whole-component `**` (`dir/**`, `**`, `{a,b}/**`, or braces that produce one, e.g. `d/{*,}*`): plain bash and zsh read it one level deep, so a script two folders down that globstar-on bash runs was never read | Always judge the word as bash with globstar on (`GLOBSTAR_EXPANDER`), every file it reaches within the 64-word cap; never read a `shopt` in the call's text. Braces are expanded by the real bash with `set -f` (`BRACE_EXPANDER`), never by the guard. No globstar, or no bash: unread, refused. | `shellExpand`, `globstarReach` (`325`) |
| 36 | zsh missing: a word whose braces make `**` (`bash {*,}*/run.sh`, `d/{*,}*/x`) judged one level deep, since the pattern as written holds no `**` | The recursive test also runs on the words bash's braces make (one `set -f` run per judgement, `braceCache`, shared with row 35). A failed brace run makes every braced pattern with `*` recursive (fail closed), on the zsh-missing path only. The expansion-cache key includes the home folder. | `recursiveReach`, `braceWords`, `braceCache` (`328`) |

## Rules

- **Never model a shell feature to find what it runs.** Modelling expansion, a wrapper's option grammar or which commands create files is a default-allow list; each review round finds the next entry. Refuse every spelling outside a small allowlist of plain forms. Rejected approaches (do not retry): a brace/glob expansion engine, a per-wrapper value-option table, a CREATORS list.
- **Expansion is the real shell's.** A glob or brace script or program word is expanded by `/bin/bash --norc --noprofile` and `/bin/zsh -f` (PATH lookup only where `/bin` has none): argv only, minimal env, the call's folder, 2 s timeout, 64-word cap (`shellExpand`). Every file either shell names is judged. A pattern holding `$`, a backtick, `(`, a character outside `PATTERN_WORD`, or `^`, `#` or a `~` after its start is refused before any shell sees it.
- **Stdin per source (`213`).** `shellStdin` yields the text of each source: here-documents, input file names, and text piped in. Each source is judged on its own **and** joined: a joined-only reading loses a deny when one source ends in a backslash; a split-only reading misses a command cut over two here-strings. An option's value (`-o pipefail`) is not a script. `-s` before the script word makes the rest arguments, not a script. Extend `shellStdin`, never add a second stdin reader.
- **Fed input.** A shell given no script is refused only when the line may feed its input: after a `|`, inside a group or loop that is piped into, with an input redirection or here-document on the line, or an `eval` piped into. Otherwise its input is the Bash tool's own, so `bash --version`, `bash -v` and `zsh -V` are allowed.
- **Behind any wrapper.** `judgeLater` judges at SECONDARY reach: a missing script or an unfed input does not refuse there.
- **Missing script.** Refused when the line may run something first (another command not only piped in, or a `>` redirect). A lone `bash missing.sh` is allowed.
- **Same-line writes.** `lineWrites` collects `>` targets, the last operand of `cp`, `mv`, `ln`, `install`, `rsync`, `scp`, `tee` operands, `dd of=`, `curl -o`, `wget -O`, and in-place `sed`/`perl`, compared by real path. `pnpm build && bash scripts/x.sh` stays allowed.
- **Built text.** Unread kinds: `missing`, `input`, `built`, `other`. A `-c`, `eval` or here-string text with a word from a command substitution, a parameter expansion or a decoded quote (`$'...'` with a backslash, `$"..."`) is `built`. It refuses only on the call's own line (its `-c`, `eval` and piped texts, and what a wrapper on it runs). Inside a script file read from disk (the `readingFiles` stack) it is allowed, and the file's literal parts are still judged.
- **Decoded words.** A decoded program, script, interpreter or input word is refused everywhere, inside files too. A plain `$'...'` without a backslash reads as its text.
- **env.** `-S`, `-iS`, `-S'...'` and `--split-string` are split before the program is found. `env -C <dir>` before a shell or interpreter is refused, not resolved. `BASH_ENV=f` and `ENV=f` make `f` a script of every shell the line starts; `ZDOTDIR=d` adds `d/.zshenv`, `.zprofile`, `.zshrc` and `.zlogin`. A value holding `$` or a pattern is unread.
- **The hook's prefilter.** `maestro-approval-guard.js` calls the guard only past `INTERPRETER_RUN` (with `eval` and `env`), `DOLLAR_PROGRAM` (a command starting with `$`) and `DECODED_WORD` (`$'` or `$"`). A new spelling must pass the prefilter as well as the guard.
- **Shells inside program text.** Each string literal in `node -e`, `python3 -c` and the like whose first command is a shell is judged, and argument lists (`execFileSync("bash", ["run.sh"])`, `subprocess.run(["bash", "run.sh"])`) too. A non-literal element, or `spawn("bash", args)`, is unread.
- **Refusals name the file and the workaround.** A refusal for text inside a script names the file that holds it, with `(run from <path>)` when another script started it. `ScriptRefusal.fix` ends the reason with "To go on without the user: <fix>." Each refusal kind has its text in `FIX`; a new refusal adds one.

## Deliberate refusals and their workarounds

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

## Accepted limits

| Limit | Why it stays |
| --- | --- |
| A command built from pieces at run time (concatenation, variables, `join`) | It cannot be resolved without running it. Refused on the call's own line, allowed inside a script file from disk (`eval "$(ssh-agent -s)"`, `sh -c "pnpm $c"`): see Built text. |
| Globbed python or ruby scripts (`python3 r*.py`) | Only shell and node script words are expanded; other interpreters keep their verdict. |
| A missing node script | Judged once it exists; the missing-script refusal covers shells only. |
| `cd` before the script | Paths resolve from the call's folder, not after a `cd`; the fix names the path to use. |
| `/etc/zshenv` | `zsh -f` still reads the system file. |
| ssh or `docker exec` | SECONDARY reach: the script may run elsewhere, so a missing script or an unfed input does not refuse. |
| Shell text inside a node or python script file | Only inline program text is scanned. |
| `BASH_ENV` reaching a shell a node or python script file starts | Not followed. |
| A variable in an unquoted here-document body fed to a shell (`bash <<EOF` with `$X`) | Read as written. |
| Python `\N{...}` escapes | Read as written only. |
| A script file fed on a shell's input (`bash < a.sh`, `cat a.sh \| bash`) holding built text | Judged as line input, so built text refuses; the fix `bash <file>` works. |
| A deep script judged through `cat f \| bash` is refused without its file name | Fed text never carries one. The refusal names the input; run the file by its plain path in its own call. |
| A write the line makes after the run (`bash run.sh; cp x run.sh`) | False refusal: the order on the line is not modelled. |
| Code a test runner executes without naming its file | The guard judges named files only. |
| A script run directly (`./run.sh`) | The guard reads a file only when an interpreter runs it (node, bash, python and the like). |
| On a macOS host whose only bash is 3.2 (no globstar), a trailing-`**` word is refused even when globstar is off | False refusal. A Homebrew bash found by path or name is trust-by-name, so it is ruled out (`325`, m074). |
| With no bash installed, a pattern holding `{` and `*` is unread | Fail closed: brace expansion needs the real bash. |
