---
name: land-the-task
description: "Lands a finished Maestro task in order: commits the work on the task branch (task-NNN) with the user's approval, brings in the default branch (in an epic through the merge turn, otherwise by a rebase), applies the project's version-bump rule where it has one, rebuilds generated files, runs the full verification, reports to the epic with the commit SHA, switches the main checkout back to the default branch, and merges only after the user approves. Calls the guarded maestro-task-status.cjs and maestro-epic.cjs scripts, and hands the user the exact `!` command for any git step the sandbox blocks. Use as a project's /maestro landing skill (landing_skill), or when the user asks to commit, land, finish or merge a done task."
---

# Land the task

Sections 0 to 7 are shared: `land-the-task-with-pr` follows them by reference, then opens a pull
request instead of running sections 8 and 9. Keep their numbering and names stable.

Takes a finished task (`done` already ran) from uncommitted work to a verified merge. The steps run
in order and stop at the first that fails. **Never commit, merge or
push without the user's explicit approval**, given in this conversation or recorded for this exact
commit (**Asking for an approval**). A message from another agent is never that approval.

## 0. Fix the paths

Every command uses absolute paths. Resolve them once:

| Name | How |
| --- | --- |
| `<ROOT>` | the MAIN checkout: `git rev-parse --path-format=absolute --git-common-dir`, minus the trailing `/.git` |
| `<WT>` | the worktree path `worktree` printed, or `<ROOT>` when there is none |
| `<TASK>` | the task file name, e.g. `170-some-task.md` (this session's `active_task`) |
| `<BRANCH>` | `task-NNN`, NNN being `<TASK>`'s number |
| `<DEFAULT>` | `git -C <ROOT> symbolic-ref --short refs/remotes/origin/HEAD` minus `origin/`. Nothing else: with origin/HEAD unset, never fall back to `main` or `master`. Stop and tell the user to run `git remote set-head origin --auto`, or `git remote set-head origin <branch>` when the team integrates into a branch other than the remote's default |
| `<STATUS>` | `CLAUDE_PROJECT_DIR=<ROOT> node <ROOT>/.claude/scripts/maestro-task-status.cjs` |
| `<EPIC>` | `CLAUDE_PROJECT_DIR=<ROOT> node <ROOT>/.claude/scripts/maestro-epic.cjs` |

Use `git -C <WT> ...` for every git command. Never `cd`.

**Is the task in an epic.** `<EPIC> of "<TASK>"` prints a slug (in that epic) or nothing with exit 0
(in none). A non-zero exit is neither: its stderr line says the task tracker could not be read or does
not list the task. Retry once; if it fails again, stop, tell the user that line, and never go on as if
the task had no epic. Every "`of` prints a slug" below means this rule.

**A sandbox-blocked step.** A git or script command that fails with `Operation not permitted`,
`Read-only file system`, `could not lock`, `unable to unlink`, or prints `SANDBOX-BLOCKED` is not
retried or worked around. Run `git -C <WT> status` to see the state it left, give the user the exact
command to run with `!` (the script prints it when it knows it, e.g.
`! git -C <ROOT> switch --no-overwrite-ignore <DEFAULT>`) and wait.

**Asking for an approval** (the commits of steps 2 and 5, the merge of step 9). No epic: ask the user
in this session. In an epic, first run the approval check: on the host, the text
`<STATUS> excluded approval-check` prints (the installed plugin's copy, pinned to this project; the
sandbox exclusion matches only that text), alone in its call with no prefix; a printed `! ` line is the
user's to run. In a containerized worker, `node .claude/scripts/maestro-epic.cjs approval-check`.
Append:

```bash
--task "<TASK>" --stop <commit|merge> --commit <sha>
```

`<sha>` is `git -C <WT> rev-parse HEAD` before a commit, `git -C <ROOT> rev-parse <BRANCH>` for the merge.

| It prints | Do |
| --- | --- |
| `APPROVED` | Do not ask anyone; carry the step out |
| `NOT-APPLICABLE` | Ask the user in this session |
| `NOT APPROVED (rejected)` | Stop; the recorded reason is a requested change |
| Any other `NOT APPROVED` | Do what its text says. With `approvals_in_manager`: add the proposed commit message or merge plan to the task's latest review file, run `node .claude/scripts/maestro-epic.cjs approval-request` with the same flags, do what it prints, wait for the manager's `[manager message]`, then check again; the user answers in the manager session. `FALLBACK` means ask the user here; a failed send means run the request again with `--unreachable`, then ask here. A containerized worker cannot detect a dead manager and may wait: if the user says it is gone, do the same (`approval-request --unreachable` in this pane) |

A PreToolUse gate enforces this: when a record settles the stop (the manager judges, or
`approvals_in_manager` is on), `git commit` and `git merge` (in Bash or a Code Mode `REPL` snippet)
are denied until that stop's record exists for the commit. An approval given in this session, or a
task with no epic, has no record and nothing is denied. On the host this is permission-level
protection, not a Docker worker's isolation.

When you ask here, start the question with `Commit` or `Merge` (`Commit with this
message?`, `Merge <BRANCH> into <DEFAULT>?`) and offer `Yes` and `No`: the review gate recognizes that
shape and holds it back when a record or the manager session settles the stop. Run the check first
whatever the wording. Conversely, a data question shaped like `Merge <word> into <word>?` with a `Yes`
option is held back as a merge approval; it cannot create one, but under `approvals_in_manager` it
could trigger an unwanted request, so word it differently.

**A containerized worker** (`MAESTRO_WORKER_RUNTIME` is `docker`) lands through the host. Its view of
the main checkout's git state, `<DEFAULT>` included, can be stale, and `.git`'s own files are
read-only to it. It commits on `<BRANCH>` in `<WT>` as below, except:

| Step | In a container |
| --- | --- |
| 3 | Skip: against a stale `<DEFAULT>` a rebase reports "up to date" and does nothing. A container never rebases. It brings the default branch in only by merging the commit the manager hands over in its merge turn (**The merge turn**); outside it, never merge `<DEFAULT>` |
| 4 | Never read the version from `<DEFAULT>` or bump here (a bump on a stale base): name the project's version rule in the `Merge request:` so the host applies it in the merge turn |
| 6 | As section 6's table: with a merge to come, run nothing here; with a pull request, run it here |
| 7 | With a merge to come, the report says `full verification left to the landing`, never a result you do not have. The manager's acknowledgement starts your merge turn |
| 8 | Skip: `switch-back` refuses in a container |
| 9 | Never merge here, and send no `Merge request:` before your `tested` run is green. After the approval, `<STATUS> merge "<TASK>"` changes nothing and prints the host-side `excluded merge` command, which the host session runs (it only prints) to get the exact `!` line on the installed plugin's copy. In an epic, send the manager a report starting `Merge request:` naming the task, the commit and that command; outside one, give the user the command to run in a host session. Wait for the host's output and relay its `VERIFY` line |

### The merge turn (a Docker worker's landing `288`, a host worker's `315`)

A Docker worker's merge runs only git on the host: no `verify_command`, no `landing.regenerate`, no
other project command (except the default branch's own `landing.worktree_teardown`), with git hooks
and fsmonitor off. It trusts instead the worker's full verification recorded for the exact commit:
that `tested` run is the task's one full run. The order is always: commit approval, merge of the
handed commit, `tested`, merge approval.

1. The manager gives one worker at a time the turn (`maestro-epic.cjs merge-turn <task> --base <sha>` hands over the host's default-branch SHA); the others wait.
2. Ask for the commit approval for `<BRANCH>`'s current commit (`approval-check --stop commit` with `git -C <WT> rev-parse HEAD`).
3. Merge the handed commit, never rebase, with exactly `git -C <WT> merge <sha>`, alone in one Bash call: `<WT>` absolute, `<sha>` in full, no option but `--no-ff` or `--no-edit`. The landing gate accepts this one command under the commit approval; any other merge needs the merge approval. On a conflict, resolve it in `<WT>` and run `git commit` under the same approval (`git merge --continue` is refused).
4. Run `<STATUS> tested "<TASK>" --base <sha>`. It refuses unless the branch contains that SHA, runs the full verification in the container and records `{commit, base, result}`. A red result goes to the manager (section 6).
5. Ask for the merge approval for the new commit (no commit approval of its own; the single merge approval and the merge-plan sequence are unchanged). `merge` refuses, changing nothing and printing the next step, when the record is missing, red, for another commit, or the default branch moved since `<sha>` in anything but bookkeeping (`status.json`, task and review files, `.claude/epics/**`, `scribe-output/**`, stamp-only skill version changes). A conflict outside `status.json` and `scribe-output/**` comes back to you with the merge undone.
6. A branch that changes a file the host itself runs (`.claude/settings*.json`, `.claude/scripts/**`, `.claude/hooks/**`, a file a registered hook runs, `.claude/skills/**`, `.claude/agents/**`, `.claude/rules/**`, `.claude/maestro.json`, `.mcp.json`, `CLAUDE.md`, a tracked git hooks folder, plugin source run from the checkout, a file the worktree teardown could run) merges only with the user's recorded answer for that commit. `merge` finds these in git, not in your report; the manager asks with `approval-escalate --reason host-run-change`.

**A host worker in an epic (`315`)** takes the same turn instead of a host rebase, the manager sending
it by `SendMessage`. Its sandbox cannot move `<BRANCH>`, so steps 2 to 4 become:

1. Ask for the commit approval for `<BRANCH>`'s current commit. A host worker's approvals are always the user's: the manager escalates them and never approves them itself.
2. Detach HEAD at the branch's tip: `git -C <WT> switch --detach`.
3. Merge with exactly `git -C <WT> merge <sha>`, alone in one call. On a conflict, resolve it in `<WT>` and run `git commit` (same approval). A conflict only in generated plugin libs or their mirrors is resolved with `pnpm --dir <WT> refresh:runtime`, run by the user as a `!` command, then the parity test.
4. Move `<BRANCH>` to the merge commit with your worktree's advance-branch command (the `node .../maestro-advance-branch.cjs --task <NNN> --worktree <WT>` entry in `<WT>/.claude/settings.local.json`'s `sandbox.excludedCommands`), alone in its call. It only fast-forwards and puts HEAD back on `<BRANCH>`.
5. Run `<STATUS> tested "<TASK>" --base <sha>`, then ask for the merge approval for the new commit.

The host's `merge` of a host worker's task runs the verify command on the merged result unless the
green `tested` run covers the same code.

The test record is the worker's claim. A false one can put broken code on the default branch, never
make the host run code: no project command but the worktree teardown runs there, that one is never
read from the task branch, and whether a task is a Docker worker's comes from a host-written launch
record, not from anything the container can write.

## 1. Be on the task branch

- In a worktree, `<WT>` is already on `<BRANCH>`.
- In the main checkout, `git -C <ROOT> branch --show-current` must be `<BRANCH>`. If it is
  `<DEFAULT>` with the work uncommitted there, ask the user before `git -C <ROOT> switch -c <BRANCH>`
  (the changes come along). Never `git checkout -B` or `--track`.

## 2. Commit on the task branch

Show `git -C <WT> status --short` and a proposed commit message (conventional, naming the task). Stage
only the task's own files, by path: never `git add -A` past files the task did not touch, never
`.env*` or credentials. Commit once approved (**Asking for an approval**, `commit`) and note the SHA
(`git -C <WT> rev-parse --short HEAD`).

## 3. Rebase onto the default branch

Only for a task with no recorded worker: an epic's worker, Docker or host (`315`), brings the default
branch in only in its merge turn.

```bash
<STATUS> rebase "<TASK>"
```

It rebases `<BRANCH>` onto `<DEFAULT>` in the checkout that holds it. A conflict only on the generated
paths of `landing.regenerate` (`<ROOT>/.claude/maestro.json`) is rebuilt with the configured command
and the rebase continues, so give the call a long timeout (600000 ms). Relay its output. On
`rebase STOPPED` the rebase stays in progress: show the user the listed files, never resolve one
without asking, and run `git -C <WT> rebase --abort` only if the user asks. A generated file the
configuration does not cover is rebuilt with the project's own step (step 5), not hand-merged. On
`rebase REFUSED`, follow what it prints.

## 4. Apply the project's version rule (only where it has one)

If the project's `CLAUDE.md` or `.claude/rules/` require a version bump for the files this task
changed (e.g. "every change under `plugins/<name>/` bumps its `plugin.json` version"), set the
**next** version from the one on `<DEFAULT>` after the rebase, not the one the branch started with,
bumping the component the rule names. No rule: skip.

## 5. Rebuild generated files

If the project documents a generation step for files this task touched (committed bundles, mirrored
copies), run it from `<WT>`, then `git -C <WT> status --short` again. A path the sandbox blocks gets
the `!` hand-off (step 0).

In a containerized worker, `.claude/scripts` and `.claude/settings.json` are read-only by design: never
run `pnpm refresh:runtime` there. Ask once, as soon as the plugin changes are complete and before the
commit stop, for exactly `pnpm --dir <WT> refresh:runtime` on the host (`<WT>` from
`git rev-parse --show-toplevel`; the user pastes it with `!`; plain `pnpm refresh:runtime` would
refresh the main checkout instead). Under manager approval the request goes to the manager, who relays
it; with no manager, ask in your own pane. Once it is said to have run, re-run the parity test and the
affected tests, not the full verification, and only then send the commit request with the green
result. A parity failure caused only by the missing refresh is never reported as a red suite.

If steps 3 to 5 changed anything, commit it on `<BRANCH>` once approved (**Asking for an
approval**, `commit`, with the new HEAD) and take the new SHA.

## 6. Verify

The project's full verification runs once per task, at its landing:

| Task | The one full run |
| --- | --- |
| Docker worker, merge | Not here: the `tested` run of **The merge turn**. Go on to step 7 |
| Docker worker, pull request | Here, in the container, before the push (no merge turn) |
| Host worker, merge | Here, recorded: `<STATUS> tested "<TASK>" --base <sha>`, `<sha>` being the commit handed in the merge turn, or for a plain session's branch the commit step 3 rebased onto (`git -C <WT> merge-base HEAD <DEFAULT>`). Long timeout (600000 ms). `merge` then skips its own run when the merged code is identical. A task in no epic has nowhere to record it: run the command below instead, and `merge` runs it again |
| Host worker, pull request | Here, before the push |

Until then, and for the commits of steps 2 and 5, the type check and the affected tests are enough.

The command, run in `<WT>` (`tested` finds it itself): `verify_command` in
`<ROOT>/.claude/maestro.json`, else the `package.json` `verify` script, else `test`, through the
package manager its lockfile names (`pnpm-lock.yaml`: `pnpm`, `yarn.lock`: `yarn`,
`bun.lock`/`bun.lockb`: `bun`, `package-lock.json`: `npm`). Never assume `pnpm verify`. With none,
say the result is UNVERIFIED, never passing.

A red suite stops here: report it, and fix nothing outside the task without asking. A containerized
worker under manager approval reports it to the manager and waits, never fixing, rerunning or retrying
on its own. The manager routes it by the table below and answers: fix it (one attempt), rerun it
(once), or wait for the user. The attempt count is kept per task by `maestro-epic.cjs suite-failed`,
never per commit (a new commit does not reset it), and no count makes a red suite approvable:
`approve` refuses any merge whose suite is not green.

| Failure | Goes to |
| --- | --- |
| the worker's change broke a test | back to the worker, one fix attempt |
| looks temporary | one rerun |
| still red after that fix attempt or rerun | the user |
| already failing on the default branch | the user, with a proposed ticket |
| the fix would weaken or delete a test, or change scope | the user |
| a security finding, or any push | the user |

## 7. Report to the epic

Only when `<EPIC> of "<TASK>"` prints a slug. Write the report to a file under the session's temp
directory and run:

```bash
<EPIC> report --task "<TASK>" --file <report file>
```

It names the commit SHA from step 2 or 5, what was run on it and the result, and says either
`full verification green on it` (step 6 ran it) or `full verification left to the landing` (a Docker
worker whose merge turn is still to come); a run that has not happened is never written as green. The
script refuses, writing nothing, a done report whose SHA is missing, does not exist, or is not on
`<BRANCH>` (or `<DEFAULT>` once merged): fix it and run again. If the output names a manager session,
send it ONE short `SendMessage` line naming the report file.

## 8. Switch the main checkout back (main-checkout runs only)

When the task was committed in `<ROOT>` (no worktree):

```bash
<STATUS> switch-back
```

It refuses, changing nothing, while tracked changes remain, checks first that every path the switch
rewrites is writable, and never overwrites a local file git does not track, ignored ones included: the
switch stops with `FAILED`, changes nothing and names what is in the way.

**A local file in the way** (also one git names when the user runs the printed command):

| Case | Ask |
| --- | --- |
| In an epic with a live manager (`of` prints a slug, and its manager is in `ListAgents`) | The manager: one short `SendMessage` naming the task and each file; wait for the answer |
| Outside an epic, or no live manager | The user |

Only move or rename the file to a free name (check nothing exists there, use `mv -n`); never delete or
overwrite it. Then run `switch-back` again and report what moved where to whoever answered. The
manager's answer covers only that file, never a commit, merge or push.

On `SANDBOX-BLOCKED`, or a `FAILED` naming no file, it prints the exact
`! git -C <ROOT> switch --no-overwrite-ignore <default>`: give it to the user unchanged and wait. On
`STOPPED PARTWAY` it prints `! git -C <ROOT> status`: give the user that and leave how to finish to
them. Never suggest `switch --discard-changes` or `--force` (they delete uncommitted changes and
overwrite ignored files), and never switch by hand after any of these.

## 9. Merge, only after the user approves

The script owns every git argument: run the commands `merge-plan` prints, as printed, and never
compose one.

1. **Plan.** `<STATUS> merge-plan "<TASK>"` (read-only). The first line is `MERGE-PLAN READY` or
   `MERGE-PLAN NEEDS`. Each `STEP n <kind>: <command>` line is a ready, quoted command. `BOOKKEEPING`
   paths need no step: the merge commits them. `BLOCKER` lines must be fixed first (then plan again).
   A `CHOOSE <path>` line is an untracked file the branch also adds with different content, which a
   stash cannot give back over the branch's copy, so it has no steps: put the two options in the
   `BLOCKER` line to the user, run neither, and plan again after they choose. `BEHIND n <base>
   merges=conflicts` plus `CONFLICT <file>` lines: see **A branch that conflicts with the default
   branch**.
2. **One approval.** Ask for the merge once (**Asking for an approval**, `merge`), showing the plan:
   the steps, and each local change's path with what happens to it. Continue only on a yes or
   `APPROVED`. A plan that changed after the approval (run `merge-plan` again before the steps and
   compare the `STEP` lines) needs a new approval.
3. **Run the steps in order**, each exactly as printed:
   - `restore`, `remove-copy`, `commit`: changes identical to the branch's copy, copies of the
     branch's new files, files new in this checkout.
   - `set-aside`: differing local changes go into the stash named on the `STASH` line
     (`maestro-merge-<BRANCH>`).
   - `merge`: the printed command (the installed plugin's copy, pinned to this project; never a
     sandbox exclusion, since it runs the verify command). Long timeout (600000 ms); relay its output
     verbatim: the verification summary, the full log's path, then the `VERIFY` line. It commits the
     landing record itself.
   - `restore-stash`: puts the set-aside changes back. On a conflict git keeps the stash: name it
     (`git -C <ROOT> stash list`) to the user and stop. Never drop it.
4. **A step the sandbox blocks** (printed as `SANDBOX-BLOCKED`): join the commands of every
   remaining step with `&&`, in order, into ONE line and give the user that single `!` line. Run no
   earlier step yourself. When they answer, run `merge-plan` and `git -C <ROOT> stash list` and relay
   the remaining state.
5. **Before this skill ends** a stash made for the merge has either been restored or been named to
   the user (its `maestro-merge-<BRANCH>` name and the file it holds). Never end with an unreported
   stash.

Any local change `merge-plan` does not list is a reason to stop and ask, not to improvise.

### A branch that conflicts with the default branch

`merge-plan` reports `BEHIND n <base> merges=clean` (no rebase needed) or `merges=conflicts` with each `CONFLICT` file, found read-only. A worker's branch, Docker or host (`315`), is never rebased, by the worker or the host: `merge-plan` prints no rebase step for it, and its conflict goes back to it through the merge turn. Only for a task with no recorded worker the host rebases, with at most two `!` commands:

1. The `rebase-start` step (`<STATUS> rebase "<TASK>"`). It stops at the conflict.
2. Resolve the listed files and run the tests they affect, then give the user the `rebase-continue`
   step (stage the conflicting files and continue).

A conflict only in a generated plugin lib or its `.claude/scripts/lib` mirror keeps its named
resolution: rebuild with `pnpm refresh:runtime`, run the parity test, then continue. The rebase is a
new commit: ask for the merge approval again and run `merge-plan` once more.

### What `merge` does

It merges with `--no-ff`, removes the worktree if any, deletes the branch, records the landing result
on the task (`merged`, or `refused` with the reason), then, for a host worker's task, runs the verify
command on the merged result unless step 6 recorded it green on the same code, and prints one of these
lines. Relay it, the skip line included:

| Line | Meaning |
| --- | --- |
| `VERIFY PASSED` | the merged result is green |
| `VERIFY SKIPPED: ... identical to commit <sha> ...` | nothing ran again: the merged code is the code of `<sha>`, recorded green in step 6 |
| `VERIFY FAILED (exit N)` | the merge is in place and red: fix and verify again before calling it done |
| `VERIFY NOT CONFIGURED` | nothing was run: the merged result is unverified |

Any doubt (no record, a red one, other code on either side) makes it run. A Docker worker's merge
prints instead that no project command ran on the host (apart from the worktree teardown, when one
ran).

When the project sets `landing.worktree_teardown` in `<ROOT>/.claude/maestro.json`, `merge`,
`mark-merged` and the epic's `finish-worker` run it before removing the worktree; inside a worker
container it never runs (the worktree and branch are kept and the host commands printed, in order). A
failure never blocks the merge: give the user the exact `!` rerun command the note names (resources
may be left behind). Read [references/worktree-teardown.md](references/worktree-teardown.md) before
setting or changing that command, or when a teardown note, or a merge asking about files it could run,
needs explaining.

On a `REFUSED` or `SANDBOX-BLOCKED`, follow what it prints. Never pass `--accept-ignored`, and never
push or open a pull request unless the user asks.

### Landed some other way

The landing result is written only by the task-status command (`<EPIC> ready` and `show` print it):

- **A pull request is open** (the user asked for one; a project that lands every task this way sets
  `landing_skill` to `land-the-task-with-pr`, which records it itself):
  `<STATUS> land-result "<TASK>" pr-opened <url> --head <sha> --commit-record`, `<sha>` being the PR's
  head commit (`--commit-record` commits the tracker on the local `<DEFAULT>`, unpushed, so the later
  pull is not blocked). Dependent tasks wait until it is marked merged.
- **Merged by hand or through the PR**: once the local `<DEFAULT>` has the commit,
  `<STATUS> mark-merged "<TASK>"`. For a pull request it refuses until the recorded head is on the
  local `<DEFAULT>`. When the PR landed as a different commit (squash or rebase merge), name it:
  `<STATUS> mark-merged "<TASK>" --merged-as <sha>`; that commit must be on the local `<DEFAULT>`.
