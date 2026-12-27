# The pinned git guard reads a shell started through another program

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In a pinned run, the git spawn planner in `protected-plugin.ts` judges each command before it starts, given either as an argument list or as one command string. A shell named directly has its `-c` script read. A shell started through a program that runs another program (`env`, `nice`, `timeout`, `xargs`, `find`, ...) does not: its script is never read and the command gets a plain `pin`.

Confirmed on 2026-12-25 by calling the exported `planGitSpawn` on plugin 0.16.159 (it only returns a plan; nothing ran). The script is `git --git-dir=elsewhere status` unless shown.

- String form, `pin` where `bash -c '<script>'` is refused: `env`, `nice`, `nohup`, `timeout 5`, `command`, `exec`, `xargs`, `sudo -u x`, `setsid`, `find . -exec` and `time -p` before a shell and its `-c`; the chain `env nice bash -c`; `flock f bash -c` (`flock` is not in the planner's list of programs that run another program); and `command eval '<script>'`, though `eval` alone is refused.
- String form, programs that take the command as text, `pin`: `env -S`, `script -c` (also `-qc`), `flock f -c`, `watch`, `parallel`.
- Argument-list form: `env` or `nice` before `bash -c '<script>'` is refused only because the text shows the word git. With the name in quotes (`g''it --git-dir=elsewhere status`) or built at run time (`$X --git-dir=elsewhere status`) it gets `pin`, while `bash -c` with the quoted name is refused. `flock f bash -c '<script>'` gets `pass`.
- A shell with no script behind such a program (`env bash`, in both forms) gets `pin`, while `bash` reading its script from stdin is refused.

Make both forms judge a shell behind such a program as they judge the same shell named directly: its `-c` script is read by the same rules, a shell reading stdin is refused, and a chain is followed. Text that a program runs as a command is read the same way or refused. A setter (`eval`, `unset`, `.`, `printf -v`, ...) behind `command` or `time -p` is refused as it is alone, but only when it is the program they run, meaning their first word that is not an option. It is never looked for among all later words: `timeout 60 eslint .` must keep its pin. `parallel` also takes commands from its input, so it is refused when nothing after it can be a command: only options or numbers follow, or `:::` comes first.

Reading the script is not enough when the environment does not reach the shell, because a pin only sets variables on the call. Today `env -i bash -c 'git status'`, `env -u GIT_DIR bash -c 'git status'`, `nice env -i git status` and `sudo git status` get `pin` in the string form, and so does `nice env -i bash -c` with a quoted git name in the argument-list form. The same holds for `exec -c bash -c 'git status'` and `exec -c git status` in the string form (`exec -c` empties the environment), and for `nice env PATH=/x bash -c` with a quoted git name in the argument-list form, where `env`'s own rule is checked only when `env` comes first. So an `env` option before a shell or git is refused in both forms and inside a chain, `env`'s refusal of `PATH=` and `GIT_*=` applies at every `env` in a chain, an `exec` option group holding `c` (`-c`, `-cl`, `-lc`) before a shell or git is refused in the string form, and `sudo` and `doas` are refused when what they run holds git.

The argument-list form keeps every refusal it has today; the new reading only adds refusals there. The string form keeps allowing plain git behind such a program (`nice git status`), except for the environment cases above.

Find the shell by scanning the later words, as the approval guard does behind a wrapper. Do not model each program's options: the guard-design skill lists a per-wrapper option table as a rejected approach. That guard is the model for finding the shell only, not for a shell with no script. Every shell `-c` text the scan finds is judged. A shell with no script is refused only when it is the last word or only options follow it. A scan cannot tell `find . -name bash` or `xargs grep bash` from `env bash`, so those two are refused as well: an accepted false refusal, named in the catalogue. `command -v <word>` and `command -V <word>` only look a name up and start nothing, so exactly that form keeps the verdict it has today. A shell that runs inside a container (`docker` or `podman`, `exec` or `run`, `compose` included) is left alone behind such a program, as it is without one. That holds only when `exec` or `run` is the word right after `docker` or `podman`, or right after `docker compose` or `podman compose`, before the shell word, and never behind `find`, where those words can be folders. Any other shape is read, not skipped, so `timeout 600 docker compose -f x.yml exec app sh -c 'CI=1 pnpm test'` is refused for its assignment: an accepted false refusal, named in the catalogue. When the planner still cannot tell, it refuses, and the report names the false refusals found.

The fix reads, it does not ban, because a project's `verify_command` reaches the planner as a string: the pinned host `merge` runs it on the merged result. A harmless one behind such a program must keep running. A script that is refused under a plain `bash -c` today (a variable assignment, for example) will now be refused behind `env` or `timeout` too. That is accepted for consistency, but the refusal must name the reason, and the done report must say so.

Wait for task 407, build on its shared shell-name set and its `busybox` reading, and reproduce the cases above on merged main first. This is a code change with tests, a plugin version bump and a rebuild of the generated libs. It edits guard code: read the guard-design skill first and update its bypass catalogue. Limits the catalogue already accepts (git started by a project script, by `pnpm` or by `make`) stay as they are.

## Acceptance criteria

- [ ] A test goes through every program in the planner's exported list that is not a shell and shows `refuse` for a shell's `-c` behind it, in both forms, for `bash` and for `busybox sh`. It is seen failing before the fix with `git --git-dir=elsewhere status` in the string form (except plain `time`, already read) and with git's name in quotes in the argument-list form
- [ ] The same script with git's name disguised (`g''it`, `\git`, `$'\x67it'`), and with a command name built at run time, is refused behind `env` and `nice` in both forms
- [ ] Options and operands before the shell do not hide it (`nice -n 5`, `timeout 5`, `exec -a x`, `time -p`), nor does a chain (`env nice bash -c`, `busybox env sh -c`); `command eval`, `command unset GIT_DIR && git status` and `command . ./x.sh` are refused; a test covers each
- [ ] The text given to `env -S` (also `-S'...'` attached, `-iS` and `--split-string=`), `script -c` (also `-qc`), `flock f -c`, `watch` and `parallel` is read or refused in both forms, and a test covers each; `parallel` with no command word (`echo '<script>' | parallel`) is refused
- [ ] `flock` is treated as a program that runs another program, and the catalogue says that a program missing from the list is still not seen
- [ ] A shell with no script behind such a program is refused in both forms when it is the last word or only options follow it; `find . -name bash` is refused for the same reason, a test records it, and the catalogue names it as an accepted false refusal; `command -v bash` and `command -v bash >/dev/null && pnpm test` still get a pin
- [ ] `env -i`, `env -u GIT_DIR` and `env -C /x` before `bash -c 'git status'`, and `nice env -i` before `bash -c 'git status'` or `git status`, are refused in both forms; `exec -c` and `exec -cl` before `bash -c 'git status'` or `git status` are refused in the string form; `nice env PATH=/x bash -c` with a disguised git name is refused in the argument-list form; `sudo` and `doas` before git, or before a shell whose script runs git, are refused in both forms
- [ ] In the argument-list form every command refused today is still refused (`nice bash -c 'git status'` included), and `nice bash -c 'pnpm test'` still gets a pin
- [ ] `timeout 600 docker compose exec app sh -c 'CI=1 pnpm test'` still gets a pin in the string form, and a shell before the `docker` word (`timeout 5 bash -c '<script>' docker exec`) is still read, as is `find docker run -exec bash -c '<script>'`
- [ ] `env bash -c 'pnpm test'`, `timeout 5 pnpm test`, `nice pnpm test`, `timeout 60 eslint .`, `command eslint .`, `env bash run.sh`, `env git status`, `pnpm verify` and `(just verify) 2>&1` still get a pin in the string form, as does `nice bash -c 'git status'`; a test covers each
- [ ] At least one refused and one allowed case go through the wrapped `spawnSync` or `execSync` with `shell: true`, not only the planner function
- [ ] The existing pinned-run and guard tests pass with no assertion weakened
- [ ] The guard-design bypass catalogue has an entry for this gap and names each form left unread with the reason, including `env -i` or `sudo` before a program that starts git itself (`env -i pnpm verify`), which still gets a pin although the settings do not reach that git, and `parallel` fed from input with an option value that looks like a command (`parallel --tmpdir /tmp`)
- [ ] The done report lists the present callers that can reach the planner with such a command, and the commands that are newly refused
- [ ] The plugin version has one patch bump and the generated libs and mirrors match their sources (the parity test passes after the user's refresh)

## Touched surfaces

- apps/maestro/src/core/protected-plugin.ts (the git spawn planner; also changed by 407, which merges first)
- apps/maestro/src/core/shell-names.ts (added by 407; used here)
- apps/maestro/test/core/ (planted-git and pinned-run tests)
- .claude/skills/guard-design/SKILL.md (bypass catalogue)
- plugins/maestro/scripts/lib/*.cjs and the .claude/scripts mirrors (generated)
- plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)

## Blocked by

- `407-the-pinned-git-guard-knows-every-shell-maestro-knows-and-the-docker-worker-marker-is-read-one-way.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q007 (2026-12-26T22:19:11.468Z)

Question:

> # 408: please relay the host refresh
>
> Task 408 has passed every step (backend, manager review, test, reviewer, scribe) and is marked done. Its plugin changes are complete, and it is ready for the commit stop.
>
> **Needed:** have the host run exactly this, in the task worktree (never plain `pnpm refresh:runtime`, which would refresh the main checkout):
>
>     ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-408 refresh:runtime
>
> The container's .claude/scripts are read-only, so the mirrors are stale and parity.test.ts fails 2 mirror checks until this runs.
>
> **After it runs:** I re-run the parity test and the affected tests, then request the commit approval.
>
> **Version:** plugin.json is at 0.16.161 from round 1, and per your note I have not rebumped. The project's rule (every change under plugins/maestro bumps plugin.json patch) is applied in the merge turn.

Answer:

> The user ran `pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-408 refresh:runtime` on the host. Rerun the parity test and the affected tests, then request the commit approval for the "commit" stop. Do not rebump: the version becomes 0.16.162 in the merge turn (main is at 0.16.161). This is not an approval of anything.

### q008 (2026-12-26T22:35:07.029Z)

Question:

> # 408 merge turn: host commands needed (one go, task-408 worktree only)
>
> The merge of a0a352e4 into task-408 is in progress, not yet committed. Its only conflict is scribe-output/guard-design.ast.json. The container's code-graph (0.3.76) refuses to regenerate that file: "guard-design.ast.json was written by code-graph@0.3.78, newer than the running code-graph@0.3.76; left unchanged." The file currently holds main's side.
>
> Done in the container: plugin.json set to 0.16.162, and just plugin-libs rebuilt the libs. The auto-merged maestro-epic.cjs bundle differed from the rebuild by one line, which is now fixed. The .claude/scripts/lib/maestro-epic.cjs mirror is read-only here and stale, and the version stamps in .claude/maestro.json / .claude/agent-forks.json need 0.16.162.
>
> Please have the user run these on the host, in this order:
>
>     ! cd /Users/samuel-d/Documents/gits/maestro-task-408 && node "<host code-graph plugin root>/scripts/code-graph.cjs" extract guard-design
>     ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-408 refresh:runtime
>
> (<host code-graph plugin root> is the host's installed code-graph plugin, 0.3.78 or newer: the scribe skill's ${CLAUDE_PLUGIN_ROOT}.) Neither command commits anything. Afterwards I stage the regenerated file, the mirror and the stamps, run the parity test, commit the merge under the fe190829 commit approval, then run tested --base a0a352e4.

Answer:

> The user ran both host commands in the task-408 worktree. Checked from the host: guard-design.ast.json is regenerated by code-graph 0.3.78 with no conflict markers, no lib mirror is stale, and plugin.json, maestro.json and agent-forks.json say 0.16.162. main is still a0a352e4. Stage those files, run the parity test, commit the merge, then run tested --base a0a352e40ba6da50fce59e7834b428d685c374be. Ask for the merge approval only if that run is green; if it is red, report the failing tests.
