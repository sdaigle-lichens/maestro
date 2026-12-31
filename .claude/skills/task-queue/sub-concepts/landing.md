# Landing (`192`)

What happens to a finished task's branch: the merge into the default branch, the rebase when that branch moved, and the one
record of the result. Commands: `maestro-task-status.cjs` `merge`, `rebase`, `merge-plan`, `tested`, `land-result`,
`mark-merged`, `pr-plan`. `merge`'s own guards and refusals are in
[Claims](task-claims.md#finishing-a-worktree-task-076).

## Project settings

The hand-edited `landing` block of `.claude/maestro.json`, read only by `resolveLandingSettings` (`landing.ts`). Paths and
globs are relative to the project; Maestro's own state is never counted.

| Key | Effect |
| --- | --- |
| `auto_commit_paths` | `merge` commits tracked changes matching these as one separate `chore` commit first. Any other tracked change still refuses. |
| `never_commit_paths` | Never committed and never block landing. They win over `auto_commit_paths`. |
| `lock_files` | While one exists, `merge` waits, printing what for and, when the file records one, its holder. |
| `lock_timeout_seconds` | Default 90. On timeout `merge` refuses and names the lock. |
| `regenerate` | `[{ "paths": [...], "command": "..." }]`. A conflict confined to these paths is resolved by running `command`. A conflict on any other path stops for the user. |
| `worktree_teardown` | See [Worktree teardown](#worktree-teardown-284). |

## The landing record

`status.json` → `landing`, one per task, written only by `maestro-task-status.cjs` and carried by both cascade twins.

| Result | Shape | Written by |
| --- | --- | --- |
| `merged` | `sha?`, `at` | `merge`, `mark-merged [--merged-as <sha>]` |
| `pr-opened` | `url`, `head`, `at` | `land-result <task> pr-opened <url> --head <sha> [--commit-record]` |
| `refused` | `reason`, `at` | `merge` when it refuses |

**Trap:** `mark-merged` on a `pr-opened` task refuses until the PR's head is reachable from the **local** default branch: pull
first. After a squash or rebase merge pass `--merged-as <sha>`, the commit the PR actually landed as.

## Bookkeeping before a merge (`209`)

`merge` first commits the main checkout's leftover bookkeeping as `chore: bookkeeping before merging task-NNN`: `status.json`,
review briefs (`212`), `.claude/epics/**` and `scribe-output/**`, modified, staged or untracked, minus `never_commit_paths`
(`isBookkeepingPath`). Any other dirty file still refuses by name. The commit is soft-reset only while HEAD is still that
commit; otherwise it stays and the message says so.

## Merge plan and one approval (`212`)

- `merge-plan <task>` is read-only (`landing-plan.ts`). It prints `MERGE-PLAN READY|NEEDS`, one line per local change
  (`BOOKKEEPING`, `RESTORE`, `SET-ASIDE`, `COMMIT`, `REMOVE-COPY`), `BEHIND n <base> merges=clean|conflicts` with `CONFLICT`
  files, and one `STEP` line per action with its quoted command.
- `land-the-task` step 9 owns the sequence: one merge approval, the steps as printed, a `SET-ASIDE` stash restored afterwards (on
  a conflict kept and named), and every sandbox-blocked step joined with `&&` into one `!` line. A plan that changes after
  approval needs a new approval.
- A bookkeeping path the branch also changes is a `SET-ASIDE`.
- **Record commit.** `merge`, `mark-merged` and `finish-worker` commit what they wrote, alone and never pushed (`chore: record
  landing of <task>`). A commit git refuses prints the uncommitted paths; the command still succeeds.
- **Stray copies.** A merge git fails partway through a read-only directory can leave the branch's new files untracked. `merge`
  deletes those equal to the branch's and reports the rest. The full verification log goes to a named `verify-<stamp>.log`.

## Who rebases, who takes the merge turn

| Task | When the branch conflicts |
| --- | --- |
| Recorded, unfinished worker, Docker or host (`315`) | The merge turn: the worker merges the handed commit. `merge-plan` prints no rebase step. |
| No recorded worker | The host rebases: `rebase-start` and `rebase-continue`, two `!` hand-offs at most. |

No skill asks a container to rebase or bump: against a stale `MAESTRO_WORKER_BASE` a rebase does nothing, and it rewrites the
approved commits. Not yet proven live: a container taking a NEW host commit into its branch. Remove this line only after a
Docker worker landed, once the default branch had moved in code, with no user step but the approvals.

## One full verification per task (`298`)

Before the landing, agents run the type check and the affected tests only: `just affected-tests` (task `438`) selects them by imports, changed message or command text and a fixed guard list, and exits 2 `INCOMPLETE` when it can't work out the selection.

| Landing | The one full run |
| --- | --- |
| Docker worker, merge | `tested` in its merge turn |
| Docker worker, pull request | `land-the-task` step 6, in the container (no merge turn) |
| Host worker, merge | `land-the-task` step 6 through `tested <task> --base <sha>`, then `merge` skips its own |
| Host task in no epic, merge | the same `tested` and `merge` pair; the record is `.claude/maestro-tasks/tested/<task>.json` (`420`) |
| Host worker, pull request | `land-the-task` step 6, before the push |
| `merge` with no landing skill | the run `merge` does after the merge |
| No landing | once, before `done` (orchestrator template, Step 4) |

- **`tested` without a turn (host only).** `--base` is required and must be on the default branch and in the task branch. A
  container without the turn is refused, with or without `--base`.
- **The host skip (`hostVerifySkip`).** A green record and no difference outside bookkeeping between the recorded and merged commit
  prints `VERIFY SKIPPED: ...`. Anything else runs the verification. A false record can only skip a test run, never make the host
  run anything.
- **No epic (`420`).** `tested` writes `.claude/maestro-tasks/tested/<task>.json`: git-ignored, one file per task, never the tracked `status.json`. `merge` reads it under the same rule as an epic's task and prints `VERIFY SKIPPED` when that rule holds. Any doubt runs the suite.
- **Sandbox skips (`420`).** A green run that skipped tests inside the sandbox prints `SANDBOX SKIPS <n>`; `merge`'s short output keeps that line. The skipped files and the line that runs them outside the sandbox: `.claude/rules/sandbox-skipped-tests.md`.

## Docker worker's merge (`288`)

Code: `merge-trust.ts`, `epics.ts`, `maestro-task-status.cjs` (`merge`, `tested`), `maestro-epic.cjs` (`merge-turn`, `suite-failed`).

- **Merge turn.** `merge-turn <task> --base <sha>` (manager) gives one worker the turn and the host's default-branch SHA. In
  order (`mergeTurnSteps`): commit approval for the branch's current commit (`410`: a Docker worker checks first and requests
  it only on a failure, since `approve --merge-turn` records it when its conditions hold; see `workers-and-landing`); merge of
  exactly that SHA (`git -C <worktree> merge <sha>`, never a rebase; a conflict is resolved in the worktree and finished with
  `git commit` under the same record); for a Docker worker, when the merge changed the lockfile, the frozen install the turn
  prints (`457`: `mergeTurnInstall`, the launcher's own `installCommandFor`; no step for an unknown package manager);
  `tested <task> --base <sha>`; merge approval for the new commit.
- **`tested`** runs the full verification in the container and writes `{commit, base, result}` into `state.json`, or (`385`), when
  that view is stale, `.tested/<task>.json`. The host reads that file only for a Docker task, preferring the record on the branch tip.
- **The gate (`297`).** `judgeHandedMerge` makes that one merge a commit stop; every other merge stays a merge stop. A worker launched
  before `297` needs a relaunch with `--resume` first. Rule and limit: `guard-design`.
- **Merge.** For a Docker worker's task the host runs no `verify_command`, no `landing.regenerate` and no other project command except
  the default branch's own [teardown](#worktree-teardown-284), with git hooks and fsmonitor off. It refuses, printing the next
  step, when the record is missing, red or for another commit, or the default branch moved since `base` in anything but bookkeeping
  (`status.json`, task and review files, `.claude/epics/**`, `.claude/managed-tasks/**`, `scribe-output/**`, stamp-only skill
  frontmatter). A conflict outside `status.json` and `scribe-output/**` goes back to the worker, merge undone. A branch changing a
  host-run file (computed from git, never the report) needs the user's signed answer for that commit.
- **Which path is a host-trusted fact (`resolveMergeRuntime`).** The container can write `state.json`, the queue and the `tested` record, so
  none can move a task AWAY from Docker. The launcher writes a launch record outside every mount
  (`~/.config/maestro/launches/<project>/<task>.json`, first write wins, also on `--resume`).

  | Launch record | Epic worker record | Path |
  | --- | --- | --- |
  | docker | any | Docker |
  | none | docker | Docker |
  | none | not docker, or no epic | host |
  | exists or its folder exists but cannot be read | any | refused, never taken for "no record" |

  In a sandboxed session the folder is hidden unless `allowRead` lists it; install and update add that entry (`327`).
  **Remaining gap:** a worker with no launch record (launched before `288`) that also forges its epic worker record takes the host
  path. Remedy: `run --resume`, which writes the record.
- **A Docker task in no epic** is refused whatever record exists (the no-epic record is read for host tasks only), and `merge` prints the steps: `create <epic>` if none,
  `link <epic> <task>`, `merge-turn`, `tested`.
- **The test record is the worker's claim.** A false one can put broken code on the default branch, never make the host run code.
  `approve` still refuses any non-green merge.
- **Renames.** The trust diffs use `--no-renames`, so both paths are checked.
- **Failures (`decideFailure`).** Worker-broke: one fix attempt, then the user. Temporary: one rerun, then the user. Preexisting (with a
  proposed ticket), weakens, security and push: the user at once. The count (`suite_attempts`) survives new commits and only routes: it
  never makes a red suite approvable.
- **Operator text (`374`)** is read per the worker's recorded runtime, not the live setting: `land-the-task/references/`
  `containerized-worker.md` and `host-merge-turn.md`, and `maestro-task-status.cjs runtime merge` for the orchestrator's Step 8.
- **One done report per Docker task (`428`).** When an end skill commits (a `landing_skill`, merge or pull request), `runtime report`
  tells a Docker worker to send no Step 6 report on uncommitted work: the landing skill sends the done report once, after its commit,
  naming it, and the `Merge request:` report still follows. A refused or impossible commit sends a blocked report (no `Outcome: done`
  line) instead. Host text is unchanged. The container reference also groups read-only git checks in one call and never re-runs a
  check whose result is already in the conversation.

## Host worker's merge turn (`315`)

A recorded, unfinished host worker (`isHostTaskWorker`) follows `mergeTurnSteps(..., host = true)`:

| # | Step | Note |
| --- | --- | --- |
| 1 | Commit approval for the branch's current commit | always the user's, asked in its own session or through the manager's relay; never `manager-judges` |
| 2 | `git switch --detach` in the worktree | the sandbox cannot set `refs/heads/task-NNN` |
| 3 | The exact handed merge, `git -C <worktree> merge <sha>`, alone in the call | accepted on `task-NNN` or on a HEAD detached exactly at the branch's tip; a conflict is finished with `git commit` under the same record |
| 4 | Advance the branch with the [`218` helper](task-claims.md#linux-worker-commit-advance-branch-218), as `excludedCommands` lists it | fast-forward only |
| 5 | `tested <task> --base <sha>` | the full run |
| 6 | Merge approval for the new commit | the user's approval |

The sandbox refuses moving the branch back (`293`), so a restore is a user `!` command. The gate's judgement and limits:
`guard-design`, "The one merge judged as a commit stop (`297`)".

## Worktree teardown (`284`)

`worktree_teardown` is one shell command run on the host, in the project root, before a task worktree is removed. Operator steps:
`land-the-task/references/worktree-teardown.md`. Code: `worktree-teardown.ts`, called by `cleanUpTaskCheckout` (`merge`,
`mark-merged`, freeform) and `removeTaskCheckout` (`finish-worker`); `teardown-run-files.ts`, called by `trustPlanFor` for `merge`.

**The command.** 10-minute timeout. `{path}` is the worktree's absolute path, already shell-quoted (add no quotes). The environment
adds `MAESTRO_WORKTREE_PATH`, `MAESTRO_TASK_BRANCH` and `MAESTRO_TASK_FILE` (empty for freeform). It must be safe to repeat: a
blocked removal can run it again.

**Safety rule: never execute any file from `{path}`, tracked or ignored.** Run the main checkout's copy by a path relative to the
project root, and use `{path}` only as an argument or data. A Docker worker can write its worktree's git index, so it can hide a
changed tracked file from `git status` (assume-unchanged, skip-worktree) and the clean check passes over it (reasoned, not reproduced).

**Order of a removal:**

| Command | Order |
| --- | --- |
| `finish-worker` | compose services (`287`), clean check, teardown, worktree removal, branch deletion |
| `merge`, `mark-merged` | clean check, teardown, git-ignored file deletion (`282`), worktree removal, branch deletion |

The clean check is an empty `git status --porcelain`. A dirty worktree is not torn down, and the removal keeps it and names it.

**Which config is read**, never the task branch's:

| Command | Config read |
| --- | --- |
| `merge` | the default branch as it was before the merge |
| `mark-merged`, `finish-worker` | the local default branch's committed file (`teardownConfigRef`; with `origin/HEAD` unset, the branch the main checkout is on, unless it is a `task-`/`freeform-` branch) |

A project that does not track `.claude/maestro.json` uses the main checkout's file. Staged but not committed, unparseable, or no
readable ref: no teardown. Any doubt is no teardown.

**Outcomes:**

| Case | What happens |
| --- | --- |
| Exits 0 | Removal goes on, with a note |
| Non-zero exit, timeout, or cannot start | Never blocks or rolls back. The note gives the command, how it ended, that resources may be left behind, and the exact `!` rerun |
| Removal fails after a teardown | The note adds that the teardown already ran, and the `git branch -d` command. `finish-worker` names the sandbox-exempt form instead, for a worker with a recorded runtime; the teardown note is on a host worker's message only. A host worker whose launch record says Docker gets `! git` lines, `branch -d` included. A worker with no recorded runtime keeps the raw `branch -d` line. |
| Inside a worker container | Nothing runs; worktree and branch are kept; the host commands print in order |
| Worker still recorded (`keepFor`) | Not torn down; `finish-worker` does it later |

**Host-run check.** With a teardown set, a Docker branch that changes a file the command could run needs the user's answer before
its merge (the `host-run-change` escalation): a justfile, Makefile, `package.json`, compose file, shell script (`.sh`, `.bash`,
`.zsh`), anything under `scripts/` or `bin/`, and every path the command names, also through `{path}/`,
`$MAESTRO_WORKTREE_PATH/` or `$PWD/`. A path with a slash that cannot be resolved (`$DIR/down.py`) matches every changed file it
might be; a bare variable or glob (`bash $SCRIPT`, `python *`) matches nothing.

It is a text check, not an isolation boundary. It does not see:

- a file reached only through another file (a recipe or script that calls `ops/x.py`), or a path the program builds itself;
- the default file of a runner not listed (`Rakefile`, `mise.toml`, `tasks.py`, `Dockerfile`);
- an interpreter or build given only the folder (`python {path}`, `docker build {path}`), or a search that runs what it finds
  (`find {path} -name down.py -exec …`);
- a path held whole in a variable set outside the command.

So keep every file the teardown executes under `scripts/` or `bin/`, or as a `.sh` file.

## Rebase writes (`209`)

`rebase` checks run in this order (`402`, `rebase-guard.ts`):

1. **Up to date.** The branch already contains the default branch: `rebase not needed`, exit 0, whatever is uncommitted.
2. **Uncommitted changes.** Any uncommitted tracked change other than a never-commit path, the tracker and the task's own file
   included, prints one `rebase REFUSED` listing every file. Commit them on the task branch once the user approves, then run it
   again. Never stash or discard them. Untracked files alone do not refuse.
3. **Writable.** An unwritable path the rebase rewrites changes nothing and prints `SANDBOX-BLOCKED`. The `!` line is
   `! git -C <checkout> rebase <onto>`, or the task-status `rebase` command when never-commit files would step aside (never a raw rebase then).
4. **Never-commit set-aside.** Those paths step aside and come back afterwards; the tracker and the task file never do.
5. **Failure.** What git left is aborted. Only a checkout with **no tracked changes before** is put back (`switch --force`,
   `reset --hard`, `clean`); any other is never reset, and no such command is printed. The message names what differs and where any
   set-aside copy is. `hadTrackedChanges` is read before anything is set aside.

## Refusing without losing a file

- A merge that refuses after its auto-commit undoes that commit; a regeneration that fails is undone.
- `switch-back` compares the checkout before and after. A local file the default branch would overwrite stops the switch and is
  named; nothing is copied or overwritten. The manager moves it to a free name; see `maestro-manager`.
- `landing-user-files.ts` watches untracked and ignored files up to 10 MiB each, 100 MiB in total, 5000 ignored files. Past a limit a
  file is fingerprinted (its change is seen, not undone); `node_modules` and nested repositories are listed as unchecked.

## Landing skill

The `landing_skill` setting, not an `end_skills` entry (see `maestro-config-model`), run last. Built-ins:
`maestro:land-the-task` (merges) and `maestro:land-the-task-with-pr`; `resolveSkillLists` keeps both out of the end list. They
call the guarded commands here rather than repeating their checks.
- **Blocked git, one line (`420`).** When the sandbox blocks git (a task in a separate worktree), the skill gives one `!` line: stage the listed files, commit from a message file, then the pinned rebase, joined with `&&`. The rebase is left out for a task with a recorded worker. Its approval check runs first; a manager-held approval comes first; asked in this session, running the line is the approval. A bump or rebuild after the rebase needs a second line. Source: `plugins/maestro/skills/land-the-task/SKILL.md`, the blocked-git line.

## Pull-request landing (`193`)

`land-the-task-with-pr` runs `land-the-task`'s steps 0 to 7, then stops before the merge. Its checks come first
(`planPrLanding`, `landing-pr.ts`), printed by `pr-plan`:

| It prints | Meaning |
| --- | --- |
| `PR-READY skill=<id> base=<branch> args=base: <branch>` | The PR skill is available and the base is `origin/HEAD`. |
| `PR-STOPPED (missing-base): ...` | `origin/HEAD` is unset. Nothing is pushed. Exit 1. |
| `PR-STOPPED (missing-skill): ...` | The `pr_skill` setting names a skill that cannot be invoked. Exit 1. |

- `pr_skill` defaults to `git:create-pr`. The base is passed explicitly, never guessed.
- `land-result … --commit-record` also commits the tracker alone on the local default branch as one `chore:` commit, never pushed, so
  `status.json` is not dirty when the user pulls the merged PR. Off the default branch it says it did not commit; run it again after
  `switch-back`.
- **Trap:** the worktree and `task-NNN` branch are kept until `mark-merged`. Nothing watches the PR: the manager runs `mark-merged`
  after the user pulls.
