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

## Container rebase (`212`)

Probed: a containerized worker's rebase onto a base and its branch ref update both succeed. A rebase that makes new commits was not probed. No skill asks a container to rebase or bump, because that makes a new commit needing a second approval. The host rebases in the merge turn when `merge-plan` says `merges=conflicts`: `rebase-start` and `rebase-continue` are two `!` hand-offs at most, never joined into the merge line.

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
