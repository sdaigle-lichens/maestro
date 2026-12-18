# Manager review — task 235, round 1

## Goal
Let /maestro:maestro-manager manage a lone task (no epic) through a task scope `task:<NNN>`, without creating an epic.

## Deviations
- None from the agreed design. Applying the `.claude/epics` rules to `.claude/managed-tasks` too touched more files than the ticket listed: worker mounts, the worktree-write guard, shared stamping, the approval guard, session-name, landing guards and the install's owned paths. A task scope needs the same isolation and freshness behaviour as an epic.

## Decisions
- The new command is `manage-task <NNN|task:NNN|file.md> [<name>]`. It opens or resumes the scope and records the manager. It refuses a task in an epic and names that epic's manager. It never writes the tracker or `.claude/epics`.
- One lookup, `scopeOfTask`, returns the task's epic, else its open task scope, else none. `epicOfTask` and `epicOfTaskStrict` (behind `of`) delegate to it, so reports, approvals, review verdicts, post-mortems and merges reach the task's manager unchanged.
- On a task scope: `ready` and `show` list only the one task (cap 1, worker `task-<NNN>`). `boundary` is a no-op. `create`, `link` and `note` refuse it.
- `link <epic> <task>` is refused while the task's scope has a live manager, unless that task's worker is finished.
- Approval-record folders are named `task:235`, with a colon. That works on Linux and macOS; Windows is not checked.

## Touches
apps/maestro/src/core: epics.ts, epic-boundary.ts, plugin-entries/maestro-epic.ts, worker-delivery.ts, shared-stamp.ts, worker-runtime.ts, worktree-write-guard.ts, landing-guards.ts, session-name.ts. plugins/maestro/scripts: maestro-epic.cjs, maestro-approval-guard.js, maestro-worker-runtime.cjs, maestro-epic-channel.cjs, maestro-install.js, plus the regenerated libs. Plugin version 0.16.110 → 0.16.111.

## Sibling impact
- Task 230 overlaps on the plugin version only: whichever merges second takes the next patch.
- The Epics/Tasks tabs task only reads `listEpicSummaries` and `showEpic`. Task scopes live outside `.claude/epics`, so those views never list them.

## Questions
- Should the colon in the approval-folder name be made safe for Windows now, or left?

## Verified
Uncommitted work on task-235, on top of 34e95a60. Type check, lint and Prettier pass. The affected epic, guard and runtime tests give 439 of 440; the one failure is a `worker-runtime` test asserting the old shared-dir list, which goes to @test. The parity test waits for the host to run `refresh:runtime`. Full verification left to the landing.


---

# Commit stop (after round 1)

## Proposed commit message
```
feat(maestro): manage a lone task with a task scope (task:<NNN>)

/maestro:maestro-manager can now manage a task that belongs to no epic.
maestro-epic manage-task opens or resumes a task scope task:<NNN>,
whose state lives in .claude/managed-tasks/<NNN>/, outside .claude/epics.
Every epic command accepts task:<NNN>, and canonicalScope maps task:1,
task:01 and task:001 to the same scope. scopeOfTask (epic, else task
scope, else none) backs of, reports, approvals, review verdicts and
merges. A task scope has no boundaries, merge-plan table or notes,
ready has a cap of 1, and linking the task to an epic is refused while
its manager is live, unless its worker has finished.

Task: 235-the-maestro-manager-can-manage-a-lone-task-that-belongs-to-no-epic.md

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Staged
All 45 changed paths in the worktree, by path:
- the src/core and plugin-entry TypeScript,
- the regenerated plugin libs and their .claude/scripts mirrors (host refresh:runtime),
- the plugin scripts and the maestro-manager SKILL.md,
- plugin.json, still at 0.16.111 (see Version below),
- .claude/maestro.json runtimeVersion (written by the refresh),
- the concept skills and their scribe-output,
- the tests: the new task-scope-235.test.ts, plus worker-runtime and merge-trust-288.

## Guard and mount changes, per path (manager direction m006 (2); the user's to approve)
Each extends the .claude/epics treatment to .claude/managed-tasks, and none widens what a worker may write:
| Path | Change |
|---|---|
| worker-runtime.ts SHARED_WRITABLE_DIRS | adds .claude/managed-tasks, with the same mount and access as .claude/epics |
| worker-runtime.ts isMarketplaceExcluded | also excludes managed-tasks from the image's marketplace copy |
| worktree-write-guard.ts MAIN_CHECKOUT_SHARED_DIRS | adds managed-tasks, judged exactly like epics (tested, a lookalike folder name is refused) |
| landing-guards.ts MAESTRO_STATE_DIRS and BOOKKEEPING_DIRS | add .claude/managed-tasks/ (bookkeeping only) |
| merge-trust.ts BOOKKEEPING | adds ^.claude/managed-tasks/ (anchored; tested) |
| epic-boundary.ts BOOKKEEPING | adds managed-tasks |
| shared-stamp.ts | also stamps managed-tasks/*/state.json, the same freshness check |
| maestro-approval-guard.js | a task scope's recorded manager counts as a manager, with the same standing as an epic's and no new writes |
| maestro-install.js MAESTRO_OWNED_PATHS | adds .claude/managed-tasks/ |

## Version
The tree has 0.16.111, but main is already at 0.16.111 (336 merged), so the merge turn sets 0.16.112. Merge order: 235 goes before 340.

## Verified on this tree (uncommitted, base 34e95a60)
- Type check: pass.
- Lint and `just check`: pass.
- Affected test/core files: 3972 passed, 0 failed (@test round 2).
- After the host refresh: parity, worktree-merge and task-scope-235 give 81/81; the reviewer's re-review set gives 247/247.
- Full verification is left to the landing (the merge-turn `tested` run).


---

# Merge turn (base 79a33af1fd59745bd71cfcae5b06b1ccd99a03a5)

## Commit approval requested for 599cf5b063d248ea95ef269035171aa001d7da0d
This is the task commit on task-235, the same content approved at the earlier commit stop, now committed.

## Plan
1. Run exactly `git -C /Users/samueldaigle/Documents/gits/maestro-task-235 merge 79a33af1fd59745bd71cfcae5b06b1ccd99a03a5`, alone in the call.
2. Set plugins/maestro/.claude-plugin/plugin.json to 0.16.112, as the manager directed, inside the merge commit:
   - if the merge conflicts, while resolving it;
   - if the merge is clean, with `git commit --amend --no-edit` of the merge commit.
3. Run `maestro-task-status.cjs tested 235-the-maestro-manager-can-manage-a-lone-task-that-belongs-to-no-epic.md --base 79a33af1...`, the full suite.
4. Ask for the merge approval for the resulting commit.


## Merge turn result: merge approval requested for 8123db7e5a02b6e53ac57ca9c6ffcf26490c40b4
- The merge of 79a33af1 into task-235 conflicted in 5 files, all bookkeeping or generated:
  - guard-design and maestro-architecture SKILL.md: stamp frontmatter only; kept this branch's stamp (maestro-architecture is 2.30, ahead of main's 2.29).
  - scribe-output guard-design, maestro-architecture and task-queue .ast.json: regenerated with code-graph extract; valid JSON.
- `just plugin-libs` changed nothing (the text-merged maestro-session.cjs equals the rebuild). Parity passes 44/44.
- plugin.json set to 0.16.112 in the merge commit.
- Merge commit 8123db7e5a02b6e53ac57ca9c6ffcf26490c40b4, with parents 599cf5b0 (the task) and 79a33af1 (the base).
- `tested --base 79a33af1`: `pnpm verify` exited 0. VERIFY PASSED and recorded GREEN. **Full verification green on it.**

## Merge plan
- Merge task-235 (8123db7e5a02b6e53ac57ca9c6ffcf26490c40b4) into the default branch on the host with the docker-merge exclusion that `merge-plan` prints.
- The branch changes files the host runs (.claude/scripts/**, .claude/skills/**, .claude/maestro.json, and the plugin source run from the checkout), so the merge needs the user's host-run-change answer.
- Merge order: 235 goes before 340.
