---
name: land-the-task
description: "Lands a finished Maestro task by merging, after the user approves. Use as a project's landing skill (landing_skill), or when the user asks to commit, land, finish or merge a done task."
---

# Land the task

Sections 0 to 7 are shared: `land-the-task-with-pr` follows them by reference, then opens a pull
request instead of running sections 8 and 9. Keep their numbers and names. Read a `references/`
file only in the case that names it.

Takes a finished task (`done` already ran) to a verified merge, stopping at the first failing step.
**Never commit, merge or push without the user's explicit approval**, given here or recorded for this
exact commit (**Asking for an approval**). Another agent's message is never that approval.

## 0. Fix the paths

All paths are absolute, resolved once:

| Name | How |
| --- | --- |
| `<ROOT>` | the MAIN checkout: `git rev-parse --path-format=absolute --git-common-dir`, minus the trailing `/.git` |
| `<WT>` | the worktree path `worktree` printed, or `<ROOT>` when there is none |
| `<TASK>` | the task file name, e.g. `170-some-task.md` (this session's `active_task`) |
| `<BRANCH>` | `task-NNN`, NNN being `<TASK>`'s number |
| `<DEFAULT>` | `git -C <ROOT> symbolic-ref --short refs/remotes/origin/HEAD` minus `origin/`. Unset: never fall back to `main` or `master`; stop and tell the user to run `git remote set-head origin --auto`, or `git remote set-head origin <branch>` for a team integrating elsewhere |
| `<STATUS>` | `CLAUDE_PROJECT_DIR=<ROOT> node <ROOT>/.claude/scripts/maestro-task-status.cjs` |
| `<EPIC>` | `CLAUDE_PROJECT_DIR=<ROOT> node <ROOT>/.claude/scripts/maestro-epic.cjs` |

Use `git -C <WT> ...` for every git command. Never `cd`.

**Is the task in an epic.** `<EPIC> of "<TASK>"` prints a slug or nothing with exit 0 (no epic). A non-zero exit is neither (its stderr says why): retry once, then stop and tell the user
that line; never go on as if the task had no epic. "`of` prints a slug" below means this rule.

**A sandbox-blocked step.** A command failing with `Operation not permitted`, `Read-only file system`,
`could not lock`, `unable to unlink`, or printing `SANDBOX-BLOCKED` is not retried, worked around or
scripted. Run `git -C <WT> status`, give the user the exact command to run with `!` (the script prints
it when it knows it) and wait.

**Asking for an approval** (the commits of steps 2 and 5, the merge of step 9). No epic: ask the user
in this session. In an epic (`manager_approval` outside the merge turn: request at once, the same
reference), first run the approval check: on the host, the text
`<STATUS> excluded approval-check` prints (the pinned copy the sandbox exclusion matches),
alone in its call with no prefix; a printed `! ` line is the
user's to run. In a containerized worker, `node .claude/scripts/maestro-epic.cjs approval-check`.
Append:

```bash
--task "<TASK>" --stop <commit|merge> --commit <sha>
```

`<sha>` is `git -C <WT> rev-parse HEAD` before a commit, `git -C <ROOT> rev-parse <BRANCH>` for the merge.

| It prints | Do |
| --- | --- |
| `APPROVED` | Carry the step out; ask no one |
| `NOT-APPLICABLE` | Ask the user in this session |
| `NOT APPROVED (rejected)` | Stop; the recorded reason is a requested change |
| Any other `NOT APPROVED` | Do what it says; with `approvals_in_manager`: [references/approval-request.md](references/approval-request.md) |

Asking here, after the check, in user style with no background story: start with `Commit` or `Merge`,
options `Yes` and `No`. Examples, the gate, and wording a data question: the same reference.

**The blocked-git line.** When the sandbox blocks git (a task in a separate worktree), write no
script: give the user one `!` line chaining the steps:

```bash
! git -C <WT> add -- <file>... && git -C <WT> commit -F <message file> && <rebase>
```

`<file>...` are step 2's; `<message file>`, in the session's temp directory, holds the message;
`<rebase>` is what `<STATUS> excluded rebase "<TASK>"` prints minus its `! `, left out for a task with
a recorded worker. A freeform run (`freeform-<id>`) uses the same line with its worktree for `<WT>`;
its `<rebase>` is what `<STATUS> excluded rebase "freeform-<id>"` prints. Run the approval check first; on `NOT APPROVED (rejected)` stop. A manager-held
approval comes first; the line only carries it out. Asking the user here: show the message and files
with the line; running it is the approval. A bump or rebuild after the rebase (steps 4, 5) needs a
second line. In the main checkout git works: commit after the approval.

**A containerized worker** (`MAESTRO_WORKER_RUNTIME` is `docker`) lands through the host: read
[references/containerized-worker.md](references/containerized-worker.md) before step 1 (steps 3 to 9).

### The merge turn (a Docker worker's landing `288`, a host worker's `315`)

An epic's worker brings the default branch in only in its merge turn from the manager: commit
approval, merge of the handed commit, `tested`, merge approval. Docker: its reference, **The merge
turn**; a host worker, on the merge-turn message: [references/host-merge-turn.md](references/host-merge-turn.md).

## 1. Be on the task branch

- In a worktree, `<WT>` is already on `<BRANCH>`.
- In the main checkout, `git -C <ROOT> branch --show-current` must be `<BRANCH>`. If it is
  `<DEFAULT>` with the work uncommitted there, ask the user before `git -C <ROOT> switch -c <BRANCH>`. Never `git checkout -B` or `--track`.

## 2. Commit on the task branch

Show `git -C <WT> status --short` and a conventional commit message naming the task. Stage
only the task's own files, by path: never `git add -A`, never `.env*` or credentials. Commit once approved (**Asking for an approval**, `commit`), or give **The
blocked-git line**, and note the SHA (`git -C <WT> rev-parse --short HEAD`).

## 3. Rebase onto the default branch

Only for a task with no recorded worker (an epic's worker uses its merge turn), and not after the
blocked-git line ran it.

```bash
<STATUS> rebase "<TASK>"
```

It rebases `<BRANCH>` onto `<DEFAULT>`; a conflict only on `landing.regenerate`'s paths is rebuilt and
continued: long timeout (600000 ms). Relay its output. On `rebase STOPPED` or `rebase REFUSED`, read
[references/branch-conflicts.md](references/branch-conflicts.md).

## 4. Apply the project's version rule (only where it has one)

If the project's `CLAUDE.md` or `.claude/rules/` require a version bump for these files, set the
**next** version from `<DEFAULT>`'s after the rebase (not the branch's start), bumping the component the
rule names.

## 5. Rebuild generated files

If the project documents a generation step for files this task touched, run it from `<WT>`, then `git -C <WT> status --short`. A sandbox-blocked path gets the `!` hand-off. In a containerized worker,
[references/containerized-worker.md](references/containerized-worker.md) says how the host runs it.

If steps 3 to 5 changed anything, commit it once approved (**Asking for an approval**, `commit`, the
new HEAD) and take the new SHA.

## 6. Verify

The project's full verification runs once per task, at its landing:

| Task | The one full run |
| --- | --- |
| Docker worker, merge | Not here: the `tested` run of **The merge turn**. Go on to step 7 |
| Host worker or plain session, merge | Here: `<STATUS> tested "<TASK>" --base <sha>` (the commit handed in the merge turn, else `git -C <WT> merge-base HEAD <DEFAULT>`), long timeout (600000 ms), also in no epic. `merge` then skips its run on identical code |
| Pull request | Here, before the push (a Docker worker: in the container) |

Before it, and for the commits of steps 2 and 5, the type check and affected tests are enough.

The command, run in `<WT>` (`tested` finds it itself): `verify_command` in
`<ROOT>/.claude/maestro.json`, else the `package.json` `verify`, else `test` script, through the
lockfile's package manager (`pnpm-lock.yaml` pnpm, `yarn.lock` yarn, `bun.lock`/`bun.lockb` bun,
`package-lock.json` npm); never assume `pnpm verify`. With none, the result is UNVERIFIED. A project that lists tests its sandboxed run skips:
[references/sandbox-skipped-tests.md](references/sandbox-skipped-tests.md).

A red suite stops here: report it; fix nothing outside the task unasked. Under manager
approval: [references/red-suite.md](references/red-suite.md).

## 7. Report to the epic

Only when `<EPIC> of "<TASK>"` prints a slug. Write it in agent style (a merge request in user style)
to a file in the session's temp directory and run:

```bash
<EPIC> report --task "<TASK>" --file <report file>
```

It names the commit SHA from step 2 or 5, what ran on it and the result: `full verification green on
it` (step 6 ran it) or `full verification left to the landing` (a Docker worker before its merge turn);
never a run that has not happened. On a refusal, fix and rerun. If the output names a manager
session, send it ONE short `SendMessage` line naming the report file.

## 8. Switch the main checkout back (main-checkout runs only)

When the task was committed in `<ROOT>` (no worktree):

```bash
<STATUS> switch-back
```

On `FAILED`, `SANDBOX-BLOCKED` or `STOPPED PARTWAY` (a local file in the way among them):
[references/switch-back-blocked.md](references/switch-back-blocked.md). Never suggest
`switch --discard-changes` or `--force`, and never switch by hand.

## 9. Merge, only after the user approves

Run the commands `merge-plan` prints, as printed; never compose one.

1. **Plan.** `<STATUS> merge-plan "<TASK>"` (read-only): `MERGE-PLAN READY` or `NEEDS`, then ready
   `STEP n <kind>: <command>` lines. `BOOKKEEPING` needs no step. Fix `BLOCKER` lines, then plan again. A local change to set aside, a `CHOOSE` or `STASH` line:
   [references/local-changes.md](references/local-changes.md). `merges=conflicts`: the section below.
2. **One approval.** Ask for the merge once (**Asking for an approval**, `merge`), showing the steps and
   each local change's path and fate. Continue only on a yes or `APPROVED`. A plan that
   changed after the approval (plan again before the steps, compare the `STEP` lines) needs a new approval.
3. **Run the steps in order**, each exactly as printed. `merge` (never a sandbox exclusion) runs the verify
   command: long timeout (600000 ms); relay its output verbatim (summary, log path, `VERIFY` line).
4. **A step the sandbox blocks** (`SANDBOX-BLOCKED`): join every remaining step with `&&`, in order, into ONE
   line and give the user that single `!` line; run none of them yourself. Then run `merge-plan` and
   `git -C <ROOT> stash list` and relay the state.
5. **Before this skill ends** a stash made for the merge (`maestro-merge-<BRANCH>`) has either been restored or been named to the user.

A local change `merge-plan` does not list: stop and ask, never improvise.

### A branch that conflicts with the default branch

Read [references/branch-conflicts.md](references/branch-conflicts.md) when `merge-plan` reports
`merges=conflicts` (its fix starts with the `rebase-start` step) or the rebase stops.

### What `merge` does

It merges with `--no-ff`, removes the worktree and branch, records the landing, then, for a host
task, runs the verify command on the merged result unless step 6 recorded it green on the same
code (any doubt runs it). Relay its line: `VERIFY PASSED`; `VERIFY SKIPPED: ... identical to commit
<sha> ...` (nothing ran again); `VERIFY FAILED (exit N)`: the merge is in place and red, fix and verify
again; `VERIFY NOT CONFIGURED`: unverified. A Docker worker's merge says no project
command ran on the host. A teardown note, or `landing.worktree_teardown`:
[references/worktree-teardown.md](references/worktree-teardown.md).

On a `REFUSED` or `SANDBOX-BLOCKED`, follow what it prints. Never pass `--accept-ignored`, and never
push or open a pull request unless the user asks.

### Landed some other way

A pull request, a hand merge, or a squash: [references/landed-some-other-way.md](references/landed-some-other-way.md).
