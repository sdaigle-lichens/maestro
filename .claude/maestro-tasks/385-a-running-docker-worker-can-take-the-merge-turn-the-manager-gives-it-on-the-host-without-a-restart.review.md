# 385 manager review, round 1 (direction only)

## Goal
A running Docker worker takes the merge turn given on the host after its state.json view went stale, with no restart: option A as amended by q047 F1-F6.

## Deviations
- No new tests yet: @backend left them to @test (12 behaviours B1-B12 handed over on the channel, incl. gate pass on stale view, refusals for released/leftover/other-task/other-commit, host reads state.json only).
- F6 folders are created by createEpic, openTaskScope and the launcher (maestro-worker-runtime, right after stamping), not inside shared-stamp.ts: importing the new module there changed four unrelated bundles.
- The 383 audit-row correction ("recordTestRecord never runs in a container") was in the 383 inbox report only; the correction is written in the task-queue skill, the report itself is left untouched.
- hostVerifySkip unchanged (host workers only, per F5); trustPlanFor now passes the branch tip to readTestRecord.

## Decisions
- New module merge-turn-files.ts (added to guarded-files.txt): turn data in empty file names <seq>-<task>-<base> / <seq>-<task>-released, seq = max+1 under the host's state lock, older pruned; malformed name or a tie = no turn (fail closed).
- mergeTurnOf: on a stale view reads only the newest turn file; host and fresh views read state.json.
- tested on a stale view writes .tested/<task>.json; refuses with the old stale wording only when no turn file names the task.
- Restart wording kept everywhere until the live check.

## Touches
epics.ts, merge-turn-files.ts (new), plugin-entries maestro-epic.ts and maestro-worker-runtime.ts, maestro-task-status.cjs, maestro-worker-runtime.cjs, regenerated libs (maestro-epic, maestro-stop-instructions, maestro-worker-runtime), guard-design SKILL.md + guarded-files.txt, task-queue SKILL.md + landing.md.

## Sibling impact
Same files as 383 (landed). .claude/scripts mirrors need the host's `! pnpm --dir /home/superadmin/gits/maestro-task-385 refresh:runtime` (parity shows 2 mirror failures until then). plugin.json bump left to whoever merges.

## Questions
- OK to leave the 383 inbox report unedited, with the correction in the task-queue skill?
