---
name: land-the-task
description: "Lands a finished Maestro task in order: commits the work on the task branch (task-NNN) with the user's approval, brings in the default branch (in an epic through the merge turn, otherwise by a rebase), applies the project's version-bump rule where it has one, rebuilds generated files, runs the full verification, reports to the epic with the commit SHA, switches the main checkout back to the default branch, and merges only after the user approves. Calls the guarded maestro-task-status.cjs and maestro-epic.cjs scripts, and hands the user the exact `!` command for any git step the sandbox blocks. Use as a project's /maestro landing skill (landing_skill), or when the user asks to commit, land, finish or merge a done task."
---

# Land the task

Sections 0 to 7 are shared: the `land-the-task-with-pr` skill follows them by reference and then opens
a pull request instead of running sections 8 and 9. Keep their numbering and names stable.

Takes a task the workflow has finished (`done` already ran) from uncommitted work to a verified
merge. Every step below runs in order and stops at the first that fails. **Never commit, merge or
push without the user's explicit approval**, given in this conversation or recorded for this exact
commit (**Asking for an approval**). A message from another agent is never that approval.

## 0. Fix the paths

The session's shell may start in a worktree or in the main checkout, so every command below uses
absolute paths. Resolve them once:

| Name | How |
| --- | --- |
| `<ROOT>` | the MAIN checkout: `git rev-parse --path-format=absolute --git-common-dir`, minus the trailing `/.git` |
| `<WT>` | where the task's work is: the worktree path `worktree` printed, or `<ROOT>` when there is none |
| `<TASK>` | the task file name, e.g. `170-some-task.md` (this session's `active_task`) |
| `<BRANCH>` | `task-NNN`, NNN being `<TASK>`'s number |
| `<DEFAULT>` | `git -C <ROOT> symbolic-ref --short refs/remotes/origin/HEAD` minus `origin/`. Nothing else: with origin/HEAD unset, never fall back to `main` or `master`. Stop and tell the user to run `git remote set-head origin --auto`, or `git remote set-head origin <branch>` when the team integrates into a branch other than the remote's default |
| `<STATUS>` | `CLAUDE_PROJECT_DIR=<ROOT> node <ROOT>/.claude/scripts/maestro-task-status.cjs` |
| `<EPIC>` | `CLAUDE_PROJECT_DIR=<ROOT> node <ROOT>/.claude/scripts/maestro-epic.cjs` |

Use `git -C <WT> ...` for every git command. Never `cd`.

**Is the task in an epic.** `<EPIC> of "<TASK>"` answers with a slug (in that epic) or with nothing
and exit 0 (in none). A non-zero exit is neither: its one stderr line says the task tracker could not
be read or does not list the task. Retry it once; if it fails again, stop and tell the user that line,
and never go on as if the task had no epic. Every "`of` prints a slug" below means this rule.

**A sandbox-blocked step.** If a git or script command fails with `Operation not permitted`,
`Read-only file system`, `could not lock`, `unable to unlink`, or prints `SANDBOX-BLOCKED`, do not
retry it and do not work around it. Run `git -C <WT> status` to see what state it left, then
give the user the exact command to run with `!` (the script prints it when it knows it, e.g.
`! git -C <ROOT> switch --no-overwrite-ignore <DEFAULT>`) and wait for them.

**Asking for an approval** (before the commits of steps 2 and 5 and before the merge of step 9).
When `<EPIC> of "<TASK>"` prints an epic slug, first run the approval check. On the host, get its
exact text with `<STATUS> excluded approval-check` (the installed plugin's copy, pinned to this
project; the sandbox exclusion matches only that text) and run it with the arguments below appended,
alone in its call and with no prefix. A printed line starting `! ` is the user's to run. In a
containerized worker run `node .claude/scripts/maestro-epic.cjs approval-check` instead. Arguments:

```bash
--task "<TASK>" --stop <commit|merge> --commit <sha>
```

`<sha>` is `git -C <WT> rev-parse HEAD` before a commit, and `git -C <ROOT> rev-parse <BRANCH>` for
the merge.

| It prints | Do |
| --- | --- |
| `APPROVED` | Do not ask anyone; carry the step out |
| `NOT-APPLICABLE` | Ask the user in this session |
| `NOT APPROVED (rejected)` | Stop; the recorded reason is a requested change |
| Any other `NOT APPROVED` | Do what its text says. With `approvals_in_manager` that is: add the proposed commit message or merge plan to the task's latest review file, run `node .claude/scripts/maestro-epic.cjs approval-request` with the same flags, do what it prints, wait for the manager's `[manager message]`, then check again. `FALLBACK` means ask the user here; a failed send means run the request again with `--unreachable`, then ask here. A containerized worker cannot detect a dead manager and may wait: if the user says it is gone, do the same (`approval-request --unreachable` in this pane) |

A PreToolUse gate enforces this check: when a record settles the stop (the manager judges, or
`approvals_in_manager` is on), `git commit` and `git merge` (in Bash, or inside a Code Mode `REPL`
snippet) are denied until that stop's record exists for the commit. When the user approves in this
session, or the task has no epic, there is no record and nothing is denied.

The user then answers in the manager session. On the host this is permission-level protection, not
the isolation a Docker worker has. No epic: ask the user in this session.

When you ask the user here, start the question with `Commit` or `Merge` (`Commit with this
message?`, `Merge <BRANCH> into <DEFAULT>?`) and offer `Yes` and `No`. The review gate recognizes
that shape and holds it back when a record or the manager session settles the stop; a question worded
otherwise may not be caught, so run the check above first whatever the wording. The reverse also
holds: a data question worded like `Merge <word> into <word>?` with a `Yes` option is held back as if
it were a merge approval. It cannot create an approval, but under `approvals_in_manager` it could
trigger an unwanted approval request, so word such a question differently.

**A containerized worker** (`MAESTRO_WORKER_RUNTIME` is `docker`) lands through the host. Its view of
the main checkout's git state, `<DEFAULT>` included, can be stale, and `.git`'s own files are
read-only to it. Commit on `<BRANCH>` in `<WT>` as below, with these changes:

| Step | In a container |
| --- | --- |
| 3 | Skip the rebase: against a stale `<DEFAULT>` a container's rebase reports "up to date" and does nothing. A container never rebases. It brings the default branch in only in its merge turn (**The merge turn**, below), by merging the commit the manager hands over. Outside the merge turn never merge `<DEFAULT>` in the container |
| 4 | Do not read the current version from `<DEFAULT>` and never bump in the container: a bump is a new commit on a stale base. Name the project's version rule in the `Merge request:` so the host applies it in the merge turn |
| 6 | Follow the table of section 6: with a merge to come, run nothing here; with a pull request, run it here |
| 7 | With a merge to come, the report says `full verification left to the landing`, never a result you do not have. The manager's acknowledgement starts your merge turn |
| 8 | Skip: `switch-back` refuses in a container |
| 9 | Never merge here, and send no `Merge request:` before your `tested` run is green. After the approval, `<STATUS> merge "<TASK>"` changes nothing and prints the host-side `excluded merge` command, which the host session runs (it only prints) to get the exact `!` line on the installed plugin's copy. In an epic, send the manager a report starting `Merge request:` naming the task, the commit and that command; outside an epic give the user the command to run in a host session. Wait for the host's output and relay its `VERIFY` line |

### The merge turn (a Docker worker's landing `288`, a host worker's `315`)

A Docker worker's merge runs only git on the host: no `verify_command`, no `landing.regenerate`, no other project command (except the default branch's own `landing.worktree_teardown`, when the project sets one), and git hooks and fsmonitor are off. What it trusts instead is the worker's own full verification, recorded for the exact commit. That `tested` run is the task's one full run:

The order is always: commit approval, merge of the handed commit, `tested`, merge approval.

1. The manager gives one worker at a time the turn: `maestro-epic.cjs merge-turn <task> --base <sha>` hands over the host's default-branch SHA. The other workers wait.
2. You ask for the commit approval for `<BRANCH>`'s current commit (`approval-check --stop commit` with `git -C <WT> rev-parse HEAD`).
3. You merge the handed commit, never rebase, with exactly `git -C <WT> merge <sha>`, alone in one Bash call: `<WT>` as an absolute path, `<sha>` in full, and no option but `--no-ff` or `--no-edit`. The landing gate accepts this one command under the commit approval; any other merge needs the merge approval. On a conflict, resolve it in `<WT>` and run `git commit`: the same approval covers it, so ask for nothing new (`git merge --continue` is refused).
4. You run `<STATUS> tested "<TASK>" --base <sha>`. It refuses unless the branch contains that SHA, runs the project's full verification in the container, and records `{commit, base, result}` for the task. A red result goes to the manager (section 6, **Verify**).
5. Ask for the merge approval for the new commit. It needs no commit approval of its own. The single merge approval and the merge-plan sequence are unchanged. `merge` then refuses, changing nothing and printing the next step, when the record is missing, red, for another commit, or the default branch moved since `<sha>` in anything but bookkeeping (`status.json`, task and review files, `.claude/epics/**`, `scribe-output/**`, stamp-only skill version changes). A conflict outside `status.json` and `scribe-output/**` goes back to you with the merge undone.
6. A branch that changes a file the host itself runs (`.claude/settings*.json`, `.claude/scripts/**`, `.claude/hooks/**`, a file a registered hook runs, `.claude/skills/**`, `.claude/agents/**`, `.claude/rules/**`, `.claude/maestro.json`, `.mcp.json`, `CLAUDE.md`, a tracked git hooks folder, plugin source run from the checkout) merges only with the user's recorded answer for that commit. `merge` finds these in git, not in your report; the manager asks the user with `approval-escalate --reason host-run-change`.

**A host worker in an epic (`315`)** takes the same merge turn instead of a host rebase: the manager sends the turn's message by `SendMessage`. Its sandbox cannot move `<BRANCH>` itself, so steps 2 to 4 change:

1. Ask for the commit approval for `<BRANCH>`'s current commit. A host worker's approvals are always the user's: the manager escalates them and never approves them itself.
2. Detach HEAD at the branch's tip: `git -C <WT> switch --detach`.
3. Merge the handed commit with exactly `git -C <WT> merge <sha>`, alone in one call. On a conflict, resolve it in `<WT>` and run `git commit` (the same approval). A conflict only in generated plugin libs or their mirrors is resolved with `pnpm --dir <WT> refresh:runtime`, which the user runs as a `!` command, then the parity test.
4. Move `<BRANCH>` to the merge commit with your worktree's advance-branch command (the `node .../maestro-advance-branch.cjs --task <NNN> --worktree <WT>` entry in `<WT>/.claude/settings.local.json`'s `sandbox.excludedCommands`), alone in its call. It only fast-forwards and puts HEAD back on `<BRANCH>`.
5. Run `<STATUS> tested "<TASK>" --base <sha>`, then ask for the merge approval for the new commit.

The host's `merge` for a host worker's task is unchanged: it runs the verify command on the merged result unless the green `tested` run covers the same code.

The test record is the worker's claim, nothing more. A false record can put broken code on the default branch. It can never make the host run code, because no project command but the worktree teardown runs on the host, that one is never read from the task branch, and whether a task is a Docker worker's comes from a host-written launch record, not from anything the container can write. The teardown has its own rules: see **The worktree teardown** below.

## 1. Be on the task branch

- In a worktree, `<WT>` is already on `<BRANCH>`.
- In the main checkout, `git -C <ROOT> branch --show-current` must be `<BRANCH>`. If it is
  `<DEFAULT>` and the work is uncommitted there, ask the user before creating it:
  `git -C <ROOT> switch -c <BRANCH>` (the uncommitted changes come along). Never use
  `git checkout -B` or `--track`.

## 2. Commit on the task branch

Show the user `git -C <WT> status --short` and a proposed commit message (conventional, naming the
task). Stage only the task's own files, by path. Never `git add -A` past files the task did not
touch, and never stage `.env*` or credentials. Commit only once approved (**Asking for an
approval**, `commit`). Note
the SHA: `git -C <WT> rev-parse --short HEAD`.

## 3. Rebase onto the default branch

An epic's worker skips this step, a host worker too (`315`): it brings the default branch in only in
its merge turn (above). This step is for a task with no recorded worker.

```bash
<STATUS> rebase "<TASK>"
```

It rebases `<BRANCH>` onto `<DEFAULT>` in the checkout that holds it. A conflict only on the
generated paths of `landing.regenerate` (`<ROOT>/.claude/maestro.json`) is rebuilt with the
configured command and the rebase continues, so give the call a long timeout (600000 ms). Relay its
output. On `rebase STOPPED` the rebase is left in progress: show the user the listed files, never
resolve one without asking, and run `git -C <WT> rebase --abort` only if the user asks. A generated
file the configuration does not cover is rebuilt with the project's own step (step 5), not
hand-merged. On `rebase REFUSED`, follow what it prints.

## 4. Apply the project's version rule (only where it has one)

Read the project's `CLAUDE.md` and `.claude/rules/`. If they require a version bump for the
files this task changed (for example "every change under `plugins/<name>/` bumps its
`plugin.json` version"), set the **next** version, computed from the version on `<DEFAULT>` after
the rebase, not from the one the branch started with. Follow the project's rule for which
component to bump. No rule: skip this step.

## 5. Rebuild generated files

If the project documents a generation step for files this task touched (a build of committed
bundles, a refresh of mirrored copies), run it now from `<WT>`, then `git -C <WT> status --short`
again. When the step writes a path the sandbox blocks, hand the user the `!` command (step 0).
In a containerized worker (`MAESTRO_WORKER_RUNTIME` is `docker`), `.claude/scripts` and
`.claude/settings.json` are read-only by design: a `pnpm refresh:runtime` step is never run there. Ask
the user to run exactly `pnpm --dir <WT> refresh:runtime` on the host (`<WT>` is this worktree's absolute path, `git rev-parse --show-toplevel`; the user pastes it with the `!` prefix, and plain `pnpm refresh:runtime` would refresh the main checkout instead). Ask once, as soon as the plugin changes are complete and before the commit stop; under manager approval the request goes to the manager, who relays it, and with no manager you ask in your own pane. Wait until it is said to have run, re-run the parity test and the tests your change affects, not the full verification, and only then send the commit request with the green result. A parity failure caused only by the missing refresh is never reported as a red suite.

If steps 3 to 5 changed anything, commit it on `<BRANCH>` once approved (**Asking for an
approval**, `commit`, with the new HEAD) and take the new SHA.

## 6. Verify

The project's full verification runs once per task, at its landing. Where that one run happens:

| Task | The one full run |
| --- | --- |
| Docker worker, merge | Not in this step: the `tested` run of **The merge turn** above. Go on to step 7 |
| Docker worker, pull request | Here, in the container, before the push (a pull request has no merge turn) |
| Host worker, merge | Here, recorded: `<STATUS> tested "<TASK>" --base <sha>`, `<sha>` being the commit handed in the merge turn, or for a plain session's branch the default-branch commit step 3 rebased onto (`git -C <WT> merge-base HEAD <DEFAULT>`). Give it a long timeout (600000 ms). `merge` then skips its own run when the merged code is identical. A task in no epic has nowhere to record it: run the command below instead, and `merge` runs it again |
| Host worker, pull request | Here, before the push |

Until then, and for the commits of steps 2 and 5, the type check and the affected tests are enough.

The command is the project's own, run in `<WT>` (`tested` finds it by itself): `verify_command` in `<ROOT>/.claude/maestro.json`,
else the `package.json` `verify` script, else `test`, through the package manager its lockfile
names (`pnpm-lock.yaml` gives `pnpm`, `yarn.lock` gives `yarn`, `bun.lock`/`bun.lockb` gives `bun`,
`package-lock.json` gives `npm`). Never assume `pnpm verify`. With none of these, say the result is
UNVERIFIED and never call it passing.

A red suite stops here: report the failure, fix nothing outside the task without asking. A containerized worker under manager approval reports the red suite to the manager and waits: it never fixes, reruns or retries on its own. The manager routes it by the failure table below and answers with one of: fix it (one attempt), rerun it (once), or wait for the user. The count of attempts is kept per task by the command (`maestro-epic.cjs suite-failed`), never per commit, so a new commit does not reset it, and no count ever makes a red suite approvable: `approve` refuses any merge whose suite is not green.

| Failure | Goes to |
| --- | --- |
| the worker's change broke a test | back to the worker, one fix attempt |
| looks temporary | one rerun |
| still red after that fix attempt or rerun | the user |
| already failing on the default branch | the user, with a proposed ticket |
| the fix would weaken or delete a test, or change scope | the user |
| a security finding, or any push | the user |

## 7. Report to the epic

Only when `<EPIC> of "<TASK>"` prints an epic slug. Write the report to a file under the session's
temp directory and run:

```bash
<EPIC> report --task "<TASK>" --file <report file>
```

It must name the commit SHA from step 2 or 5, what was run on it and the result, and say either `full verification green on it` (step 6 ran it) or `full verification left to the landing` (a Docker worker whose merge turn is still to come). A run that has not happened is never written as green. The script
refuses a done report whose SHA is missing, does not exist, or is not on `<BRANCH>` (or on
`<DEFAULT>` once merged), and writes nothing. Fix the report and run it again. If the output names a
manager session, send that session ONE short `SendMessage` line naming the report file.

## 8. Switch the main checkout back (main-checkout runs only)

When the task was committed in `<ROOT>` (no worktree):

```bash
<STATUS> switch-back
```

It refuses, changing nothing, while tracked changes remain. It checks every path the switch rewrites
is writable first. It never overwrites a local file git does not track, ignored ones included: the
switch stops with `FAILED`, changes nothing and names what is in the way.

**A local file in the way.** The manager is the first line. This rule also covers a file git names
when the user runs the printed command.

| Case | What to do |
| --- | --- |
| In an epic with a live manager (`<EPIC> of "<TASK>"` prints a slug, and its manager is in `ListAgents`) | Send the manager one short `SendMessage` naming the task and each file, and ask what to do. Wait for the answer |
| Outside an epic, or no live manager | Ask the user |

Only move the file, or rename it, to a free name: check that nothing exists at the new path, and use
`mv -n`. Never delete or overwrite it. Then run `switch-back` again and report what moved where, to
the manager or the user who answered. This covers only that file: the manager's answer is never
approval to commit, merge or push.

On `SANDBOX-BLOCKED`, or a `FAILED` that names no file, it prints the exact
`! git -C <ROOT> switch --no-overwrite-ignore <default>` command: give it to the user, unchanged, and
wait. On `STOPPED PARTWAY` it prints `! git -C <ROOT> status` instead: give the user that, and leave
how to finish to them. Never suggest `switch --discard-changes` or `--force`: they delete uncommitted
changes and overwrite ignored files. Never switch by hand from this session after any of these.

## 9. Merge, only after the user approves

The script owns every git argument of the sequence. This skill runs the commands `merge-plan` prints,
as printed, and never composes a git argument itself.

1. **Plan.** Run `<STATUS> merge-plan "<TASK>"` (read-only; it writes nothing). The first line is
   `MERGE-PLAN READY` or `MERGE-PLAN NEEDS`. Each `STEP n <kind>: <command>` line is a ready,
   already-quoted command. `BOOKKEEPING` paths need no step: the merge commits them itself.
   `BLOCKER` lines say what must be fixed first (resolve it, plan again). A `CHOOSE <path>` line is an
   untracked file the branch also adds with different content: a stash cannot give it back over
   the branch's copy, so the plan has no steps for it. Put the two options in the `BLOCKER` line to
   the user, run neither, and plan again after they choose. `BEHIND n <base>
   merges=conflicts` plus `CONFLICT <file>` lines mean the branch must take in `<DEFAULT>`
   before it can merge: see **A branch that conflicts with the default branch** below.
2. **One approval.** Ask for the merge once (**Asking for an approval**, `merge`; where the user is
   asked, ask whether to merge), and show the plan with the question: the steps, and the path of
   each local change with what happens to it. Only on a yes or `APPROVED` continue. A plan that
   changed after the approval (run `merge-plan` again before the steps and compare the `STEP`
   lines) needs a new approval.
3. **Run the steps in order**, each exactly as printed:
   - `restore`, `remove-copy`, `commit`: changes that are identical to the branch's copy, copies
     of the branch's new files, and files new in this checkout.
   - `set-aside`: differing local changes go into the stash named on the `STASH` line
     (`maestro-merge-<BRANCH>`).
   - `merge`: the command printed on that step (the installed plugin's copy, pinned to this
     project; never a sandbox exclusion, since it runs the project's verify command). Give it a long
     timeout (600000 ms) and relay its output verbatim. It prints the verification summary and the path of the full log, then the `VERIFY`
     line, and commits the landing record on its own.
   - `restore-stash`: puts the set-aside changes back after the merge. On a conflict git keeps the
     stash: name it (`git -C <ROOT> stash list`) to the user and stop. Never drop it.
4. **A step the sandbox blocks.** A step printed as `SANDBOX-BLOCKED` cannot run from this session.
   Join the commands of every remaining step with `&&`, in the order printed, into ONE line and
   give the user that single `!` line. Run no earlier step yourself: one line, one hand-off. When
   they answer, run `merge-plan` and `git -C <ROOT> stash list` to see what state remains, and
   relay it.
5. **Before this skill ends** a stash made for the merge has either been restored or been named to
   the user (its `maestro-merge-<BRANCH>` name and the file it holds). Never end with an unreported
   stash.

A step that needs more than the plan holds (any local change `merge-plan` does not list) is a
reason to stop and ask, not to improvise.

### A branch that conflicts with the default branch

`merge-plan` reports `BEHIND n <base> merges=clean` (the merge needs no rebase) or `merges=conflicts`
with each `CONFLICT` file, found read-only. A worker's branch, Docker or host (`315`), is never rebased, by the worker or by the host: `merge-plan` prints no rebase step for it, and its conflict goes back to it through the merge turn (above). Only for a task with no recorded worker the host rebases, with at most two `!` commands:

1. The `rebase-start` step (`<STATUS> rebase "<TASK>"`). It stops at the conflict.
2. Resolve the listed files and run the tests they affect between the two commands, then give the user the
   `rebase-continue` step (stage the conflicting files and continue the rebase).

A conflict only in a generated plugin lib or its `.claude/scripts/lib` mirror keeps its named
resolution: rebuild with `pnpm refresh:runtime`, run the parity test, then continue. The rebase is a
new commit, so ask for the merge approval again afterwards and run `merge-plan` once more.

It merges with `--no-ff`, removes the worktree if any, deletes the branch, records the landing
result on the task (`merged`, or `refused` with the reason), then, for a host worker's task, runs the
verify command on the merged result unless step 6 recorded it green on the same code, and prints one of
these lines. Relay it, the skip line included:

| Line | Meaning |
| --- | --- |
| `VERIFY PASSED` | the merged result is green |
| `VERIFY SKIPPED: ... identical to commit <sha> ...` | nothing was run again: the merged code is the code of `<sha>`, where step 6 recorded the full verification green |
| `VERIFY FAILED (exit N)` | the merge is in place and red: fix and verify again before calling it done |
| `VERIFY NOT CONFIGURED` | nothing was run: the merged result is unverified |

Any doubt (no record, a red one, other code on either side) makes it run. A Docker worker's merge prints instead that no project command was run on the host (apart from the worktree teardown, when one ran).

**The worktree teardown.** A project whose tasks create resources of their own (a database, a compose
project, containers) can set one shell command in `<ROOT>/.claude/maestro.json`, which removes them
before Maestro removes the worktree:

```json
{ "landing": { "worktree_teardown": "just _worktree-teardown {path}" } }
```

- It runs on the host in `<ROOT>`, with a 10-minute limit, in `merge`, `mark-merged` and the epic's
  `finish-worker`: after the check that the worktree has no changes, and before its git-ignored files
  are deleted. `{path}` becomes the worktree's path, already quoted for the shell: do
  not put quotes around it. The command also gets
  `MAESTRO_WORKTREE_PATH`, `MAESTRO_TASK_BRANCH` and `MAESTRO_TASK_FILE` (empty when there is no task).
- `merge` reads it from the default branch as it was before the merge, so a branch never runs a command
  it sets itself. `mark-merged` and `finish-worker` read the local default branch's committed file. A
  change that is not committed there does nothing, unless the project does not track the file at all.
- A failure never blocks the merge. The note names the command and the exact `!` command to run it again:
  give it to the user, the resources may be left behind. It can run twice (a blocked removal, tried
  again), so it must be safe to repeat.
- Inside a worker container it never runs: the worktree and branch are kept and the host commands are
  printed, in order.
- For a Docker worker's task, a branch that changes a file the command could run needs the user's answer
  before the merge, as a changed settings file does: a justfile, Makefile, `package.json`, compose file or
  shell script, anything under `scripts/` or `bin/`, or a path the command names, also through `{path}/`,
  `$MAESTRO_WORKTREE_PATH/` or `$PWD/`. A path with a slash that cannot be resolved (`$DIR/down.py`,
  `{path}/*`) needs the answer for every changed file it might be. A bare variable or glob (`bash $SCRIPT`,
  `python *`) matches nothing, so it is not seen (see the list below).
- That check is made only by `merge`, for a Docker worker's task. It reads the command's text to decide
  when to ask; it does not isolate anything. It does not see:
  - a file reached only through another file (a `just` recipe or `package.json` script that calls `ops/x.py`);
  - the default file of a tool not listed above (`Rakefile`, `mise.toml`, `tasks.py`, `Dockerfile`);
  - a path the program builds itself;
  - a program given only the folder (`python {path}`, `docker build {path}`), or a search that runs what it
    finds (`find {path} -name down.py -exec ...`);
  - a path held whole in a variable set outside the command (`bash $SCRIPT`), or a bare glob (`python *`).

  So keep every file the teardown executes under `scripts/` or `bin/`, or name it `.sh`.
- **Never let the command execute any file from `{path}`, tracked or git-ignored.** Run the main checkout's
  copy, by a path relative to `<ROOT>`, and use `{path}` only as an argument or to read data. A compose
  file, a task-runner file and a dot-env file sourced by a shell count as executed. A Docker worker can
  change anything in its worktree: the check of the branch's changes does not see git-ignored files, and git has
  settings that hide a changed tracked file from `git status`, so a worktree that looks clean may not
  match its commit (a precaution: this second case has not been tested).

On a `REFUSED` or `SANDBOX-BLOCKED`, follow what it prints. Never pass `--accept-ignored` and never
push or open a pull request unless the user asks.

### Landed some other way

The landing result is written only by the task-status command (`<EPIC> ready` and `show` print it):

- **A pull request is open** (the user asked for one; a project that lands every task this way sets
  `landing_skill` to `land-the-task-with-pr`, which does this itself): record it with
  `<STATUS> land-result "<TASK>" pr-opened <url> --head <sha> --commit-record`, where `<sha>` is the
  PR's head commit (`--commit-record` commits the tracker on the local `<DEFAULT>`, unpushed, so the
  later pull is not blocked by it). The tasks that depend on this one wait until it is marked merged.
- **Merged by hand or through the PR**: once the local `<DEFAULT>` has the commit,
  `<STATUS> mark-merged "<TASK>"`. For a pull request it refuses until the recorded head is on the
  local `<DEFAULT>`. When the PR landed as a different commit (squash or rebase merge), name it:
  `<STATUS> mark-merged "<TASK>" --merged-as <sha>`; that commit must be on the local `<DEFAULT>`.
