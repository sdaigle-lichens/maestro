# Landing (`192`)

Landing is what happens to a finished task's branch once its work is done: the merge into the default
branch, the rebase when the default branch moved, and the one record of the result. The git steps are
in `apps/maestro/src/core/landing.ts` (the runners are injected); the record is `landing-record.ts`;
copies of untracked and ignored files around a git step are `landing-user-files.ts`. The commands are
`maestro-task-status.cjs` `merge`, `rebase`, `land-result`, `mark-merged`.

## Project settings

The hand-edited `landing` block of `.claude/maestro.json`. `resolveLandingSettings` in `landing.ts` is
its one reader. Every path and glob is relative to the project; Maestro's own state is never counted.

| Key | Effect |
| --- | --- |
| `auto_commit_paths` | Tracked changes matching these are committed by `merge` as one separate `chore` commit, then the merge runs. Any other tracked change still refuses and lists the paths. |
| `never_commit_paths` | Never committed and never block landing. They win over `auto_commit_paths`. |
| `lock_files` | While one exists, `merge` waits, printing what it waits for. |
| `lock_timeout_seconds` | The wait bound; default 90. On timeout `merge` refuses and names the lock. |
| `regenerate` | `[{ "paths": [...], "command": "..." }]`. A conflict confined to these paths is resolved by running `command` and continuing. A conflict on any other path stops for the user. |

## The landing record

`status.json` → `landing` on a task, one per task. Only `maestro-task-status.cjs` writes it, and both
cascade twins carry it through every rebuild.

| Result | Shape | Written by |
| --- | --- | --- |
| `merged` | `sha?`, `at` | `merge`, `mark-merged [--merged-as <sha>]` |
| `pr-opened` | `url`, `head`, `at` | `land-result <task> pr-opened <url> --head <sha>` (the pull-request landing skill) |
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
