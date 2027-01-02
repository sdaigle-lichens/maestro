# Landing code

What to know before editing the landing and merge modules. The commands and their order are in
[Landing](../../task-queue/sub-concepts/landing.md).

## Five lists of "our own files"

They look alike and are not interchangeable. Pick by the question being asked.

| Helper | File | Question | Covers |
| --- | --- | --- | --- |
| `isMaestroStatePath` | `landing-guards.ts` | Does this count as a dirty checkout? | All of `.claude/maestro-tasks/` and `.claude/epics/` |
| `isBookkeepingPath` | `landing-guards.ts` | May `merge` commit this itself? | The tracker, review briefs, `.claude/epics/`, `.claude/managed-tasks/`, `scribe-output/`. **Not a task file.** |
| `isBookkeepingMove` | `merge-trust.ts` | May the default branch move this without voiding a test record? | The above plus every task `.md`. `movedOutsideBookkeeping` adds stamp-only skill edits. |
| `isOwnState` | `landing-user-files.ts` | Is this Maestro's, not the user's? | State paths plus Maestro's other files and channels under `.claude/` |
| `BOOKKEEPING` | `epic-boundary.ts` | Is this left out of an epic's end scope? | Epics, task scopes (`managed-tasks`), task files, `scribe-output/`, anywhere in the path |

## Paths and git calls

- **Repository paths start at the git top, project paths at the project folder.** Join a repository path
  only onto `gitTopLevel`. Convert with `projectPrefixFor` and `trackerRelPath`.
- Diffs pass `-c diff.relative=false`, `--no-renames` and `-z`. Without them a nested project or a rename
  hides a path from a check.
- **End a revision with `--` when the call can also take paths** (`diff`, `log`, `rev-list`, `reset`).
  A default branch named like a tracked folder (`dev` beside `dev/`), or a tracked file named `HEAD`,
  otherwise makes git refuse as ambiguous (`314`). `switch`, `merge`, `rebase`, `merge-base` and
  `rev-parse --verify <x>^{commit}` take no path, so they need none.
- An injected git runner may trim its output. Use NUL-separated lists and blob ids, never
  `status --porcelain`, whose first column is a space.
- `defaultBranch` reads only `origin/HEAD` and never guesses. When it is unset, refuse with
  `originHeadUnsetMessage`.
- `reachableFromDefault` uses the local default branch, not the remote one.

## Trusting a Docker worker's branch

`resolveMergeRuntime`: an unreadable launch record refuses; a readable one decides; otherwise an epic
record saying docker means docker; otherwise host. The first launch record written stays.

`planTrust` refuses in this order: no test record, red, wrong commit, base not an ancestor, the default
branch moved outside bookkeeping, then host-run paths without the user's signed approval.
`planHostVerify` skips the host's run only on a green record and an empty difference. `decideFailure`
only says who handles a red run; it never makes one approvable.

`mergeTurnSteps` and `handedMergeCommand` are the only source of the merge-turn wording (`410`: the lines around them, whether a commit record came with the turn, are `handOverManagerLine` and `handOverWorkerLead` in `manager-approval.ts`).
`parseHandedMerge` matches that exact text, so change them together.

**The step between the merge and `tested`** differs by runtime:

- Host (`versionStep`): when the project requires a version bump and the branch's version is not higher than the handed
  commit's, one version-only commit, made on the still-detached HEAD before `advance-branch`.
- Docker (`dockerCommitStep`, `437`): when plugin files or their sources changed on either side, even with no conflict, resolve the
  sources, `plugin.json` and `.claude/maestro.json`, run the generation step and the parity test, then set the version if needed.
- Both: on a conflict the change goes in the resolution, with no extra commit. Otherwise it is one extra commit, which the turn's
  approval does **not** cover: run the affected tests on the merge commit and get a new commit approval for it first. With
  nothing to change, no commit.

## The merge plan

| Local copy | Step |
| --- | --- |
| Changed, and new in HEAD | `commit` (restoring would delete it) |
| Same as the branch's version | `restore` |
| Different from it | `set-aside`, stashed as `maestro-merge-<branch>` |
| Untracked, same as the branch's | `remove-copy` |
| Untracked and different | `CHOOSE`: a blocker for the user, never stashed |

`merges=unknown` means git is too old to try the merge. The trial merge writes to a scratch object
folder. A recorded Docker or host worker's conflicts get no rebase steps: they go back to the worker (`315` for a host worker; `isHostTaskWorker` decides it).

## Around the merge

- **`checkReportCommit`** applies to a report with a done line, or one starting `Merge request:`. The
  commit must be the task's own, not one it was launched from or rebased onto. After the merge, the commit
  on the default branch must name the task.
- **`checkTaskWorktreeCommitted`** (`365`) runs before a `Merge request:` report is written and before
  `approval-request --stop merge` is asked (both callers are in `plugins/maestro/scripts/maestro-epic.cjs`, not
  `epics.ts`; `maestro-task-status.cjs` `mergePreconditions` and `merge-plan` read the same function). It refuses any
  uncommitted line but the two `isToleratedWorktreeStatusLine` accepts, and fails closed on an unreadable
  `git worktree list` or `git status`, or a task with no number. A new tolerated line goes in that function only,
  never in one caller's filter.
- **`mergeTaskTrackers`**: our side wins a disagreement, `done` is never undone, the newest landing record
  wins. The caller must recompute which tasks are unblocked.
- **`resolveLandingSettings` drops an unusable value silently** (an absolute path, or one with `..`).
- **`commitAutoPaths`**: `never_commit_paths` beats `auto_commit_paths`. Lock files and Maestro state never
  match. `globToRegExp` is its own dialect. `undoAutoCommit` refuses once HEAD has moved.
- **`setAsidePaths`** changes nothing when it refuses. Its `restore()` returns the paths it could **not**
  put back; report them.
- **`regenerateConflicts`** runs nothing unless every conflict is covered by a setting and has two sides.
  It fails when a conflict marker remains or a tracked file outside the configured paths changed. Call
  `undoRegeneration` before `git merge --abort`.
- **`snapshotUserFiles`** copies up to 10 MB a file, 100 MB in all and 5,000 ignored files. The rest is
  listed in `unchecked`; never report it as verified.
- **`rebase-guard.ts`** never resets a checkout that had tracked changes before the rebase. `402`: `uncommittedRefusal` refuses before git runs; `rebaseTask` passes `hadTrackedChanges` (read before anything is set aside) to `restoreAfterFailedRebase` and `restoreCommand`, so neither the automatic put-back (no switch, reset or clean) nor a printed discard command runs. Its `uncommittedTrackedPaths` re-implements the status lists of `landing-guards.ts`; keep them in step.
