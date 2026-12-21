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


## Commit stop (proposed)

Commit on task-386 over base 2f4a5ddf, all 28 paths of `git status --short` (task files only, incl. the host-refreshed .claude/scripts mirrors and runtimeVersion 0.16.144 in .claude/maestro.json). Parity + affected tests: 137/137 across 6 files. Full verification left to the merge turn.

Message:

```
feat(epic): numbered approval records a stale Docker view can read (386)

Approval records and pending escalations are written as numbered files
(<stop>/<seq>-<commit>.json, tombstones on delete, seq under a mkdir lock on
the host) so a running container reads the newest version despite the
stale-file view; the legacy <stop>.json is still written. A container whose
host plugin is older fails closed (older-host). The --resume advice now names
only the cases that still need it. p080 did not reproduce: its source was
worker 381 running pre-383 project-copy scripts.

Plugin 0.16.144; libs and .claude/scripts mirrors refreshed on the host.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```


## Merge stop (proposed)

Merge task-386 at afc77b4d into main (--no-ff, via the host's merge command). afc77b4d = host commit 08aecf41 (the 28 task paths) + merge of main 747b2c3f (b798d3c2, clean) + re-bump plugin.json to 0.16.145 and runtimeVersion. Full verification: `tested --base 747b2c3f` ran `pnpm verify` on afc77b4d, VERIFY PASSED, recorded GREEN (log .claude/logs/verify-20261221T194413.log). The branch changes host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json), so the merge needs the user's recorded answer (host-run-change). Commit and merge were run by the user on the host for this task (p097).
