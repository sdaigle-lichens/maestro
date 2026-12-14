# Landing (`192`)

Landing is what happens to a finished task's branch once its work is done: the merge into the default
branch, the rebase when the default branch moved, and the one record of the result. The git steps are
in `apps/maestro/src/core/landing.ts` (the runners are injected); the record is `landing-record.ts`;
copies of untracked and ignored files around a git step are `landing-user-files.ts`. The pull-request
checks (`193`) are `landing-pr.ts`. The commands are `maestro-task-status.cjs` `merge`, `rebase`,
`land-result`, `mark-merged`, `pr-plan`.

## Project settings

The hand-edited `landing` block of `.claude/maestro.json`. `resolveLandingSettings` in `landing.ts` is
its one reader. Every path and glob is relative to the project; Maestro's own state is never counted.

| Key | Effect |
| --- | --- |
| `auto_commit_paths` | Tracked changes matching these are committed by `merge` as one separate `chore` commit, then the merge runs. Any other tracked change still refuses and lists the paths. |
| `never_commit_paths` | Never committed and never block landing. They win over `auto_commit_paths`. |
| `lock_files` | While one exists, `merge` waits, printing what it waits for and, when the lock file records one, its holder (`258`). |
| `lock_timeout_seconds` | The wait bound; default 90. On timeout `merge` refuses and names the lock. |
| `regenerate` | `[{ "paths": [...], "command": "..." }]`. A conflict confined to these paths is resolved by running `command` and continuing. A conflict on any other path stops for the user. |

## The landing record

`status.json` → `landing` on a task, one per task. Only `maestro-task-status.cjs` writes it, and both
cascade twins carry it through every rebuild.

| Result | Shape | Written by |
| --- | --- | --- |
| `merged` | `sha?`, `at` | `merge`, `mark-merged [--merged-as <sha>]` |
| `pr-opened` | `url`, `head`, `at` | `land-result <task> pr-opened <url> --head <sha> [--commit-record]` (the pull-request landing skill, `193`) |
| `refused` | `reason`, `at` | `merge` when it refuses |

`ready` and `show` print it. A `pr-opened` blocker keeps its dependents waiting, shown as
`waiting on merge: PR <url> open`.

**Trap:** `mark-merged` on a `pr-opened` task refuses until the PR's head is reachable from the local
default branch (`reachableFromDefault`). For a squash or rebase merge the head is not on the default
branch, so pass `--merged-as <sha>`, the commit the PR actually landed as; that commit is checked the
same way. Pull before marking.

## Bookkeeping before a merge (`209`)

`merge` commits the main checkout's leftover bookkeeping first, in one separate commit
`chore: bookkeeping before merging task-NNN`, then merges. Bookkeeping is `status.json`
(`.claude/maestro-tasks/status.json`), `.claude/epics/**` and `scribe-output/**`, modified, staged or
untracked, minus `never_commit_paths`. Any other dirty file still refuses by name. The commit is undone
with a soft reset only while HEAD is still that commit; if HEAD moved, it stays and the message says so.
Code: `isBookkeepingPath`, `bookkeepingChanges`, `bookkeepingSubject` in `landing-guards.ts`.

## Merge plan and one approval (`212`)

- `merge-plan <task>` is read-only (`planMerge`, `formatMergePlan` in `landing-plan.ts`). It prints `MERGE-PLAN READY|NEEDS`, one line per local change (`BOOKKEEPING`, `RESTORE`, `SET-ASIDE`, `COMMIT`, `REMOVE-COPY`), `BEHIND n <base> merges=clean|conflicts` (with `CONFLICT` files, from `git merge-tree --write-tree`), and one `STEP` line per action, each with its quoted command.
- `land-the-task` step 9 owns the sequence: one merge approval, the steps as printed, a `SET-ASIDE` stash restored afterwards (on a conflict it is kept and named), and every sandbox-blocked step joined with `&&` into one `!` line. A plan that changes after approval needs a new approval.
- A bookkeeping path the branch also changes is a `SET-ASIDE`, not bookkeeping. Review briefs (`<task>.review.md`, `.review-N.md`) are bookkeeping.

## Landing record commit (`212`)

`merge`, `mark-merged` and `finish-worker` commit what they wrote, alone and never pushed (`commitLandingRecord` in `landing.ts`, subject `chore: record landing of <task>`). A commit git refuses prints one line naming the uncommitted paths; the command still succeeds. A refused or undone merge writes no extra commit.

## Stray copies and merge output (`212`)

A merge that git fails partway through a read-only directory can leave the branch's new files as untracked copies. `merge` deletes those whose content equals the branch's (`removeStrayCopies`) and reports the rest. `merge` prints only `summarizeVerifyOutput` and the VERIFY line; the full verification log goes to a named `verify-<stamp>.log`.

## Container rebase (`212`, replaced by `288` and `297`)

Probed: a containerized worker's rebase onto a base and its branch ref update both succeed. No skill asks a container to rebase or bump: in its merge turn (below) it merges the handed commit. Against a stale `MAESTRO_WORKER_BASE` a rebase does nothing, and it rewrites the approved commits. The host rebases when `merge-plan` says `merges=conflicts` for a host-run landing and the task has no recorded worker: `rebase-start` and `rebase-continue` are two `!` hand-offs at most. A recorded, unfinished host worker gets the merge turn instead (see "Host worker's merge turn", `315`), and `merge-plan` prints no rebase step for it. Note n014 (`notes/212-container-rebase-check.md`) is superseded by the merge turn.
Not yet proven live: a container taking a NEW host commit into its branch (no host commit newer than the launch base existed when `288` was built; `297` fixed the gate that blocked it). Remove this line only after a Docker worker landed, once the default branch had moved in code, with no user step but the approvals.

## One full verification per task (`298`)

Before the landing, agents run the type check and the affected tests only. The published wording is in `land-the-task` section 6 (a table); here is the behaviour behind each case:

| Landing | The one full run |
| --- | --- |
| Docker worker, merge | `tested` in its merge turn |
| Docker worker, pull request | `land-the-task` step 6, in the container (no merge turn) |
| Host worker, merge | `land-the-task` step 6 through `tested <task> --base <sha>`, then `merge` skips its own |
| Host worker, pull request | `land-the-task` step 6, before the push |
| `merge` with no landing skill | the run `merge` does after the merge |
| No landing | once, before `done` (orchestrator template, Step 4) |

- **`tested` without a turn.** A host worker needs no merge turn: `--base` is required, must be on the default branch and in the task branch, and the run happens in the checkout holding the task branch. A container without the turn is refused, with or without `--base`.
- **The host skip.** `hostVerifySkip` (`maestro-task-status.cjs`) asks `planHostVerify` (`merge-trust.ts`) whether the merged commit differs from the recorded one outside bookkeeping (the paths of the `288` check). Green record and no difference: it prints `VERIFY SKIPPED: ...` naming the recorded commit. No record, a red one, no epic, another difference or an unreadable record: `merge` runs the verification. The record never changes the runtime choice, and a false one can only skip a test run, never make the host run anything.
- **No epic.** `tested` has nowhere to record, so such a host task is verified in step 6 and again by `merge`.

## Host worker's merge turn (`315`)

A recorded, unfinished host worker (`isHostTaskWorker`, `epics.ts`) takes the merge turn the way a Docker worker does, so a conflicting branch goes back to the worker and `merge-plan` prints no rebase step. A task with no recorded worker (a plain session's) keeps the two host rebase steps.

The worker's six steps, printed by `mergeTurnSteps(..., host = true)`:

| # | Step | Note |
| --- | --- | --- |
| 1 | Commit approval for the branch's current commit | the user's approval; `approvalRoute` is never `manager-judges` for a host worker |
| 2 | `git switch --detach` in the worktree | the sandbox cannot set `refs/heads/task-NNN` |
| 3 | The exact handed merge, `git -C <worktree> merge <sha>`, alone in the call | the gate accepts it on `task-NNN` or on a HEAD detached exactly at the branch's tip; a conflict is finished with `git commit` under the same record |
| 4 | Advance the branch: the `218` `maestro-advance-branch.cjs` helper, as the sandbox's `excludedCommands` lists it | fast-forward only; it moves `refs/heads/task-NNN` to the merge commit |
| 5 | `tested <task> --base <sha>` | the full run; records the test record |
| 6 | Merge approval for the new commit | the user's approval |

- **Live check (`315`).** Under the real Linux sandbox the helper fast-forwarded a branch to a two-parent merge made on a detached HEAD. Its reset back was refused by the sandbox (`293`), so a restore is a user `!` command.
- **Approvals.** A host worker's approvals stay the user's, asked in its own session. The gate's judgement and limits: `guard-design`, "The one merge judged as a commit stop (`297`)".

## Docker worker's merge (`288`)

Code: `merge-trust.ts` (pure: `planTrust`, `classifyHostRun`, `decideFailure`, `resolveMergeRuntime`, launch records), `epics.ts` (`recordTestRecord`, `claimMergeTurn`, `recordSuiteFailure`, `mergeRuntimeOf`), `maestro-task-status.cjs` (`merge`, `tested`), `maestro-epic.cjs` (`merge-turn`, `suite-failed`).

- **Merge turn.** `merge-turn <task> --base <sha>` (manager) gives one worker the turn and the host's default-branch SHA; the worker then follows one order: commit approval for its branch's current commit, merge of exactly that SHA (`git -C <worktree> merge <sha>`, never a rebase), `tested <task> --base <sha>`, merge approval for the new commit. A conflict is resolved in the worktree and finished with `git commit` under the same commit record. `mergeTurnSteps` (`merge-turn-gate.ts`) prints these steps in the `merge-turn` message. `tested` runs the project's full verification in the container and writes `{commit, base, result}` into the epic `state.json`.
- **The gate in the merge turn (`297`).** `judgeHandedMerge` (`merge-turn-gate.ts`) makes that one merge a commit stop; every other merge stays a merge stop. A worker launched before `297` keeps the older gate: relaunch it with `--resume` before its merge turn. Rule and limit: `guard-design`.
- **Merge.** One sequence. For a Docker worker's task: no `verify_command`, no `landing.regenerate`, no other project command, git hooks and fsmonitor off (`GIT_CONFIG_*` env). It refuses, changing nothing, printing the next step, when the record is missing, red, for another commit, or the default branch moved since `base` in anything but bookkeeping (`status.json`, task and review files, `.claude/epics/**`, `scribe-output/**`, stamp-only skill frontmatter). A conflict outside `status.json` and `scribe-output/**` goes back to the worker, merge undone. A branch changing a host-run file (computed from git, never the report) needs the user's signed answer for that commit.
- **Which path is a host-trusted fact.** The container can write `state.json`, `.claude/maestro-tasks/`, `status.json` and the `tested` record, so none of them can move a task AWAY from Docker. The host launcher writes a launch record outside every mount (`~/.config/maestro/launches/<project>/<task>.json`, first write wins, written on a fresh launch and on `--resume`). Resolution (`resolveMergeRuntime`): a launch record that says docker is the Docker path whatever the worker-writable files say; no launch record but the epic's worker record says docker (a worker launched before this change) is the Docker path; neither says docker is today's host merge, unchanged, a task in no epic included. A missing record never turns a host merge into a Docker one. A launch record that exists but cannot be read, or whose folder cannot be read, refuses the merge and says why: it is never taken for "no record". **Remaining gap:** a worker launched before this change that ALSO forges its own epic worker record has no launch record to contradict it and takes the host path. Remedy: relaunch it with `run --resume` on the new version, which writes the launch record. A Docker task in no epic has nowhere to record its suite run, so `merge` refuses and prints the steps that get it merged (`maestro-epic.cjs create <epic>` if none, `link <epic> <task>`, `merge-turn`, `tested`).
- **The test record is the worker's claim.** A false record can put broken code on the default branch. It can never make the host run code. `approve` still refuses any non-green merge.
- **Renames.** The trust diffs run with `--no-renames`, so a rename is listed as a delete plus an add, and both paths are checked against the host-run and bookkeeping rules.
- **Failures.** `decideFailure`: worker-broke gets one fix attempt then the user, temporary one rerun then the user, preexisting (with a proposed ticket), weakens, security and push go to the user at once. The count is per task in `state.json` (`suite_attempts`), survives new commits, and only routes: it never makes a red suite approvable.
- **Rule for task 284 (project teardown).** A project command run by an unattended merge is not allowed. Read it from the default branch as it was before the merge, or hand it to the user.

## Rebase writes (`209`)

`rebase` lists the files it would rewrite (`pathsRebaseRewrites`) and checks each is writable
(`unwritablePaths`, `fs.accessSync` W_OK) before it starts. An unwritable path changes nothing and prints
`! git -C <checkout> rebase <onto>` for the user to run outside the sandbox. A rebase that fails partway
aborts and restores the worktree; its message never says "Nothing was rebased" over a changed tree.
Code: `rebase-guard.ts` (`checkRebaseWritable`, `snapshotForRebase`, `restoreAfterFailedRebase`).

## Refusing without losing a file

- A merge that refuses after its auto-commit undoes that commit (`undoAutoCommit`); a regeneration that
  fails is undone (`undoRegeneration`).
- `switch-back` compares the checkout before and after (`snapshotCheckout`, `checkoutDifferences`). A
  local file that the default branch would overwrite stops the switch and is named. The refusal is the
  whole fix: nothing is copied or overwritten. The manager moves the file to a free name; see
  `maestro-manager`.
- `landing-user-files.ts` reads untracked and ignored files so a change can be seen. Limits:
  10 MiB per file, 100 MiB in total, 5000 ignored files. Past a limit a file is fingerprinted (its
  change is seen, not undone), and `node_modules` and nested repositories are listed as unchecked.

## Landing skill

The one landing skill is the `landing_skill` setting, not an `end_skills` entry; see the
`maestro-config-model` skill (`skill-lists` slice). The orchestrator runs it last, after the end skills.
Two built-ins are selectable: `maestro:land-the-task` (merges) and `maestro:land-the-task-with-pr` (`193`,
opens a pull request). `resolveSkillLists` keeps both out of the end list (`BUILT_IN_LANDING_SKILLS`).

## Pull-request landing (`193`)

`land-the-task-with-pr` runs `land-the-task`'s steps 0 to 7, then stops before the merge. Its checks
come first, in `planPrLanding` (`landing-pr.ts`), printed by `maestro-task-status.cjs pr-plan`:

| It prints | Meaning |
| --- | --- |
| `PR-READY skill=<id> base=<branch> args=base: <branch>` | The PR skill is available and the base is `origin/HEAD`. |
| `PR-STOPPED (missing-base): ...` | `origin/HEAD` is unset. Nothing is pushed. Exit 1. |
| `PR-STOPPED (missing-skill): ...` | The `pr_skill` setting names a skill that cannot be invoked. The message names it. Exit 1. |

- The PR skill is the `pr_skill` setting (`resolveSkillLists` → `prSkill`), default `git:create-pr`.
  The base is passed to it explicitly as `base: <default branch>`, never guessed.
- `land-result <task> pr-opened <url> --head <sha> --commit-record` records the result, then commits the
  tracker alone (`status.json`, pathspec-limited) on the local default branch as one `chore:` commit,
  never pushed. This keeps `status.json` from being dirty when the user pulls the merged PR. It needs
  the main checkout on the default branch; otherwise it says it did not commit, and the same command is
  run again after `switch-back`.
- **Trap:** the worktree and `task-NNN` branch are kept until `mark-merged`, never removed while the PR
  is open. Nothing watches the PR: the manager runs `mark-merged` after the user pulls.
