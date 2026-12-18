# Manager review brief: task 326 (round 1)

## Goal
Give the manager one epic command, `maestro-epic.cjs send --task <NNN-task.md> --file <message file>`, that types a free-form `[manager message]` line into a Docker worker's recorded pane through the shared worker-delivery code, so the approval guard never refuses a manager reply and the user never has to type one.

## Deviations
- None from F1-F8.
- merge-turn still exits 0 when its line could not be delivered: the turn itself was taken, and the output says NOT delivered with a `!` hand-off.

## Decisions
- `send`: reads the file, strips a leading `[manager message]`, folds the text to one line. It refuses inside a container, on the manager's own pane and on a pane recorded for another worker (pane checks shared with close-worker, whose behaviour is unchanged). A host worker gets "nothing sent, reach it by SendMessage". No pane, an invalid pane or unreachable herdr prints `NOT sent`, names the worker and exits 1. Only a delivered message exits 0.
- Manager-only enforcement: `send` joins `approve` and `approval-escalate` in the approval guard's manager-only subcommand check. Nothing else in the guard changes.
- The NOT-delivered fallback (review-verdict, answer, merge, merge-turn) is now a one-line `! herdr pane run '<pane>' '<line>'` for the user.
- merge-turn now delivers its own "Your merge turn" line to a Docker worker.
- Plugin 0.16.101 → 0.16.102 (patch).

## Touches
worker-delivery.ts, approval-guard.ts (manager-only regex only), epics.ts (comments), plugin-entries/maestro-epic.ts and its generated lib, plugins/maestro/scripts/maestro-epic.cjs, maestro-manager SKILL.md ("Replying to a containerized worker" and the lines pointing to it; launch and resume steps unchanged), task-queue epics.md, plugin.json, and 3 pinned assertions in existing tests. New tests per criterion come in the @test step.

## Sibling impact
- Shares approval-guard.ts and the libs with 324 and 325: whichever merges second brings main in, rebuilds the libs and re-bumps the patch.
- `.claude/scripts` mirrors are stale until the user runs `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-326 refresh:runtime` on the host; I will ask for that once, before the commit stop.

## Questions
None.


## Merge plan (merge stop, commit b0e0e47c6b355a488d71a3efb0e744bef5ccd499)

- Merge turn done: commit approval for b98daaf8 confirmed. `git -C /Users/samueldaigle/Documents/gits/maestro-task-326 merge 11df46a711d1f6b2a9ceba228c4b11c9a374434d` conflicted. Resolved in the worktree and committed as merge commit b0e0e47c (parents b98daaf8, 11df46a7).
- How each conflict was resolved:
  - `plugins/maestro/.claude-plugin/plugin.json`: version 0.16.104 (one patch above main's 0.16.103, the version rule).
  - `.claude/maestro.json`: runtimeVersion 0.16.104, to match.
  - `.claude/skills/workers-and-landing/SKILL.md`: took main's last-update, then re-stamped it (v3.26, last-update b98daaf8).
  - `scribe-output/workers-and-landing.ast.json`: took main's copy, then regenerated it with code-graph extract/apply.
- Libs rebuilt with `just plugin-libs`: the output was identical to the auto-merged libs. Parity test 44/44, so the `.claude/scripts` mirrors match without a new host refresh.
- 7 affected test files: 145/145 passed.
- Full suite: `tested --base 11df46a7` gave VERIFY PASSED (`pnpm verify`, exit 0) and recorded GREEN for b0e0e47c.
- Host-run paths changed (needs the user's recorded answer, host-run-change): `.claude/scripts/maestro-epic.cjs`, `.claude/scripts/lib/maestro-epic.cjs`, `.claude/skills/**`, `.claude/maestro.json`.
