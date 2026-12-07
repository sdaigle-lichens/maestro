---
name: land-the-task
description: "Lands a finished Maestro task in order: commits the work on the task branch (task-NNN) with the user's approval, rebases it onto the default branch, applies the project's version-bump rule where it has one, rebuilds generated files, runs the full verification, reports to the epic with the commit SHA, switches the main checkout back to the default branch, and merges only after the user approves. Calls the guarded maestro-task-status.cjs and maestro-epic.cjs scripts, and hands the user the exact `!` command for any git step the sandbox blocks. Use as a project's /maestro landing skill (landing_skill), or when the user asks to commit, land, finish or merge a done task."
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

**A sandbox-blocked step.** If a git or script command fails with `Operation not permitted`,
`Read-only file system`, `could not lock`, `unable to unlink`, or prints `SANDBOX-BLOCKED`, do not
retry it and do not work around it. Run `git -C <WT> status` to see what state it left, then
give the user the exact command to run with `!` (the script prints it when it knows it, e.g.
`! git -C <ROOT> switch --no-overwrite-ignore <DEFAULT>`) and wait for them.

**Asking for an approval** (before the commits of steps 2 and 5 and before the merge of step 9).
When `<EPIC> of "<TASK>"` prints an epic slug, first run this, typed with that relative script path
and no `CLAUDE_PROJECT_DIR=` prefix (the sandbox exclusion matches only this form, and the script
reads the main checkout's epic from a worktree too):

```bash
node .claude/scripts/maestro-epic.cjs approval-check --task "<TASK>" --stop <commit|merge> --commit <sha>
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
| 3 | Skip the rebase: against a stale `<DEFAULT>` it reports "up to date" and does nothing. The host merge integrates newer commits. To resolve a conflict it reported, ask the manager or user for the host's `<DEFAULT>` SHA and rebase onto that SHA |
| 4 | Do not read the current version from `<DEFAULT>`. Leave the bump to whoever merges when the merge plan says so; else ask the manager or user for the version on the host's `<DEFAULT>` |
| 8 | Skip: `switch-back` refuses in a container |
| 9 | Never merge here. After the approval, `<STATUS> merge "<TASK>"` changes nothing and prints the exact host command. In an epic, send the manager a report starting `Merge request:` naming the task, the commit and that command; outside an epic give the user the command. Wait for the host's output and relay its `VERIFY` line |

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
the user to run exactly `pnpm --dir <WT> refresh:runtime` on the host (`<WT>` is this worktree's absolute path, `git rev-parse --show-toplevel`; the user pastes it with the `!` prefix, and plain `pnpm refresh:runtime` would refresh the main checkout instead). Ask once, as soon as the plugin changes are complete and before the commit stop; under manager approval the request goes to the manager, who relays it, and with no manager you ask in your own pane. Wait until it is said to have run, re-run the parity test and the full verification, and only then send the commit request with the green result. A parity failure caused only by the missing refresh is never reported as a red suite.

If steps 3 to 5 changed anything, commit it on `<BRANCH>` once approved (**Asking for an
approval**, `commit`, with the new HEAD) and take the new SHA.

## 6. Verify

Run the project's full verification in `<WT>`: `verify_command` in `<ROOT>/.claude/maestro.json`,
else the `package.json` `verify` script, else `test`, through the package manager its lockfile
names (`pnpm-lock.yaml` gives `pnpm`, `yarn.lock` gives `yarn`, `bun.lock`/`bun.lockb` gives `bun`,
`package-lock.json` gives `npm`). Never assume `pnpm verify`. With none of these, say the result is
UNVERIFIED and never call it passing.

A red suite stops here: report the failure, fix nothing outside the task without asking.

## 7. Report to the epic

Only when `<EPIC> of "<TASK>"` prints an epic slug. Write the report to a file under the session's
temp directory and run:

```bash
<EPIC> report --task "<TASK>" --file <report file>
```

It must name the commit SHA from step 2 or 5 and the verification result from step 6. The script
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

Get the approval to merge `<BRANCH>` into `<DEFAULT>` (**Asking for an approval**, `merge`; where
the user is asked, ask whether to merge). Only on a yes or `APPROVED`:

```bash
<STATUS> merge "<TASK>"
```

Relay its output verbatim. It can wait and then rebuild generated files, so give the call a long timeout (600000 ms). It
refuses unless `<ROOT>` is on `<DEFAULT>` with no tracked changes other than Maestro's own
`.claude/maestro-tasks/` and `.claude/epics/` files and the `landing` settings of
`<ROOT>/.claude/maestro.json`:

| Setting | What the merge does with it |
| --- | --- |
| `lock_files` | waits while one exists, saying which, for at most `lock_timeout_seconds` (default 90), then refuses |
| `auto_commit_paths` | once every other check passes, commits the matching changes as one separate `chore:` commit (taken back if the merge then does not happen); any other tracked change refuses and is listed |
| `never_commit_paths` | leaves your local changes to these files uncommitted and does not refuse on them (for a file a tool rewrites after every commit); it wins over `auto_commit_paths` |
| `regenerate` | a conflict only on these paths is rebuilt with the configured command and the merge completes |

`merge`, `switch-back` and `rebase` move a `never_commit_paths` file only when git cannot work over
it. A moved file is saved under `maestro-held/` in the repository's git directory and put back
afterwards, your copy winning over the branch's (which stays in its commit).

It is **not** put back when the checkout is left for a step that can reset files: a rebase that
stops, a switch that stops partway, a merge that could not be aborted or was sandbox-blocked. The
output names the saved folder, which nothing deletes. Tell the user that path, and that they copy
the files back once the checkout is settled (after `rebase --continue` or `--abort`, for a rebase)
and then delete the folder. Never copy them back or delete the folder yourself unasked.

A `regenerate` command may also write untracked or ignored files. When it fails, those that were
there before are put back. When it succeeds, its version stays, the command prints where the earlier
copy was saved, and you show the user that list. git itself may overwrite or remove an ignored file
(also a whole ignored directory the branch turns into a file); when the result is a tracked file at
or above that path, those copies are saved and named the same way. One case is neither saved nor
named: a `rebase` whose commits add a path and later remove it deletes an ignored local file at that
path, and `git rebase` has no option to refuse. `node_modules`, nested repositories and files over
the copy limits (size or count) are not copied: pass on any "NOT checked", "could NOT be kept" or
"were not copied and are gone" note, and never call the checkout unchanged beyond what the output
says.

It merges with `--no-ff`, removes the worktree if any, deletes the branch, records the landing
result on the task (`merged`, or `refused` with the reason), then runs the verify command on the
merged result and prints one of:

| Line | Meaning |
| --- | --- |
| `VERIFY PASSED` | the merged result is green |
| `VERIFY FAILED (exit N)` | the merge is in place and red: fix and verify again before calling it done |
| `VERIFY NOT CONFIGURED` | nothing was run: the merged result is unverified |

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
