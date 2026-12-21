# 386 — manager review, round 1 (direction brief)

## Goal
A running Docker worker sees a re-recorded approval and the newest pending escalation without a --resume (p082), p080 is reproduced or its real source named, and the --resume advice names only the cases that still need it.

## Deviations
- p080 did NOT reproduce on current code: after a merge-turn host write on a stale view, commit-stop approval-request exits 0 (a test pins it). Named source: worker 381 ran its worktree's project-copy .claude/scripts/maestro-epic.cjs from base 1743468b (0.16.141), before the 383 fix d577fb7b reached main. Host confirmation: `git -C <main> show 60cc4f52^:.claude/scripts/lib/maestro-epic.cjs | grep -c kept-stale` prints 0; `git merge-base --is-ancestor d577fb7b 60cc4f52^` is false. No code forced into that path.
- Found, not fixed (outside the ticket): approval-request --unreachable finds the newest escalation, then markManagerUnreachable (a strict state.json write) still refuses on a stale view. Proposed as a follow-up task.

## Decisions
- Record shape as the user chose (q048): <stop>/<seq>-<commit>.json, escalations under <stop>.escalation/, host-only seq under a mkdir lock, tombstones, older pruned, newest-only read, no fallback; legacy <stop>.json still written.
- Host with no numbered files reads the legacy file (pre-386 records keep working); a container answers NOT APPROVED (older-host) with update-plugin, re-record, then --resume advice.
- A host also judges a legacy text differing from the newest numbered one; a refusal from either refuses.
- New module approval-record-files.ts (file-size rule), added to guarded-files.txt.

## Touches
approval-record-files.ts (new), manager-approval.ts, plugin-entries/maestro-epic.ts, merge-turn-gate.ts, shared-stamp.ts, runtime-instructions.ts, plugins/maestro/scripts/maestro-epic.cjs, generated libs (maestro-epic, maestro-worker-runtime, maestro-stop-instructions), plugin.json 0.16.143 -> 0.16.144, manager references containerized-worker.md and docker-workers.md, guard-design SKILL.md and guarded-files.txt; tests stale-approval-records-386 (new, 15) and manager-approval-231.

## Sibling impact
191/221/383/385 stale-view refusals unchanged. Mirrors need the user's ! pnpm refresh:runtime on the host (2 parity tests red until then). Workers on project-copy scripts older than 0.16.144 still read the legacy file: --resume after refreshing is still their fix.

## Questions
- OK to queue the markManagerUnreachable stale-write fix as a follow-up rather than widen 386?
