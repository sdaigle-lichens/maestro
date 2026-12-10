# Main is clean after a task merge and finish-worker: the merge commits the bookkeeping it writes itself, a task's review brief counts as bookkeeping, and finish-worker commits its state change

> **Closed (ticket review, 2026-12-10): folded into task 212** (its "Main is clean after a merge and
> finish-worker" bullet and acceptance criteria). Both change the same merge bookkeeping in
> landing-guards.ts and landing.ts, and the SANDBOX-BLOCKED leftover below is a merge-plan case.

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

After merging task 258 on 2026-12-07, main had five uncommitted files that the user had to ask to commit by hand (commit fc88cbf). Three come from maestro and are fixed here. (1) The merge command writes the task's landing record into the shared task tracker (status.json: result merged, sha, time) AFTER its merge commit and never commits it. (2) The task's review brief (.claude/maestro-tasks/<task>.review.md, which a Docker worker writes into the main checkout's shared records) is not counted as bookkeeping, so the merge's existing 'chore: bookkeeping before merging <branch>' commit (task 209, landing-guards' bookkeeping paths) skips it. Verified: 258's review brief was dirty before the merge and stayed dirty after it. (3) The epic command's finish-worker writes the worker's finished state into the epic's state.json and never commits it. Wanted: the merge counts the review brief of any task as bookkeeping. Once its landing record is written, the merge commits the bookkeeping it wrote itself, in one separate commit limited to those paths; the existing auto-commit helper is the template. mark-merged, the command for a hand merge or a merged PR, does the same for the record it writes. finish-worker commits its own state.json change the same way. Each commit is local, never pushed, and limited to its own paths: anything else staged or dirty stays as it was. A commit that git refuses (for example a sandbox that cannot write .git) prints one line naming the uncommitted paths and does not fail the merge or the finish. A merge that is refused or undone writes no extra commit. The fourth source of leftovers, code-graph's scribe-output/*.ast.json written after a merge, is code-graph's to fix (a note has been sent to it). It is not in scope here: the existing pre-merge commit already sweeps it. The change is code in the landing and epic logic, regression tests, the generated plugin libs and their .claude/scripts mirrors, the land-the-task skill and task-queue landing docs if they describe what a merge leaves behind, and a patch bump of the maestro plugin.

## Acceptance criteria

- [ ] A task's review brief (.claude/maestro-tasks/<task>.review.md) counts as bookkeeping, so the pre-merge bookkeeping commit includes a dirty one; a task file itself still does not count
- [ ] After a successful merge, the landing record the merge writes to the task tracker is committed in a separate bookkeeping commit limited to its own paths, and git status shows no maestro bookkeeping left by the merge
- [ ] mark-merged commits the landing record it writes, the same way
- [ ] finish-worker commits its own change to the epic's state.json in one separate commit limited to that path
- [ ] Unrelated staged or dirty files are never included in these commits and stay as they were; nothing is pushed
- [ ] A refused merge writes no extra commit; a commit git refuses prints one line naming the uncommitted paths and the merge or finish still succeeds
- [ ] A merge that stops SANDBOX-BLOCKED leaves the main checkout as it found it: no untracked copies of the branch's new files (reported 2026-12-07 by task 244's worker: two such files, identical to the committed ones, had to be removed by hand before the merge could be re-run). The cause is confirmed before the fix
- [ ] Regression tests cover each case above against a real git repository; plugin libs are rebuilt, mirrors match (parity test), and plugin.json gets a patch bump

## Touched surfaces

- apps/maestro/src/core/landing-guards.ts (bookkeeping paths)
- apps/maestro/src/core/landing.ts and the merge / mark-merged entry
- apps/maestro/src/core/plugin-entries/maestro-epic.ts or the epic logic behind finish-worker
- plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated)
- plugins/maestro/skills/land-the-task/SKILL.md, .claude/skills/task-queue/sub-concepts/landing.md (if they describe leftovers)
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- parallel OK with 238 (also landing.ts, libs, plugin.json): whichever merges second rebases

## Blocked by

None — can start immediately
