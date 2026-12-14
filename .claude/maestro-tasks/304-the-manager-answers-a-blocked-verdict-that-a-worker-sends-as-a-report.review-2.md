# 304 — commit request

## Changed

- plugins/maestro/skills/maestro-manager/SKILL.md: new section `## A worker's blocked report` (placed before `## A worker's question`); The loop step 1's done-report rule now exempts a blocked report
- plugins/maestro/.claude-plugin/plugin.json: 0.16.76 → 0.16.77 (patch)
- apps/maestro/test/core/manager-blocked-report-304.test.ts: new test pinning the rule
- .claude/skills/maestro-architecture/sub-concepts/handoff-contract.md: the `blocked` paragraph now says the manager answers a blocked report, acks only after answering, and the worker resumes once a host step is confirmed

## Did

- @backend: wrote the rule and the Loop exemption and bumped the version. In round 2 it added the `[manager message]` marker to the containerized clause.
- manager review: m005 on-track.
- @test: added the test. Round 1 failed on the missing marker; round 2 passed.
- @scribe: updated the maestro-architecture handoff-contract sub-concept.

## Deviations from the ticket

None. The orchestrator's `blocked` wording from 225 is in `plugins/maestro/templates/maestro/SKILL.md`; the rule was checked against it.

## Verified

- Commit: not made yet (this is the commit stop; base 7b72028a).
- Run: the new test plus the 15 test files that read the manager skill or plugin.json: 16 files, 353 tests, all pass. Lint and format are clean on the new test.
- Full verification left to the landing.

## Corrections since the last round

- The containerized-worker clause now names the `[manager message]` marker (found by @test, round 1).

## Proposed commit

Files staged by path: the four above.

```
feat(maestro-manager): answer a blocked verdict a worker sends as a report

The manager skill gains a rule for a blocked report: it reads the report and
never code, recognises it by content, and answers with a rerun, a host step or
the exact step for the user. It acks only after answering, tells the worker by
name when it may resume, and never does task work. The Loop's done-report rule
no longer applies to it. Patch bump to 0.16.77; pinned by
manager-blocked-report-304.test.ts.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge plan

- Committed as ba438d59 (approved, r019), then rebased onto main 5fd6c656 as 8171fa9f.
- Full verification: `pnpm verify` on 8171fa9f, recorded GREEN (`tested --base 5fd6c656`). Full verification green on it.
- Plan: `merge-plan` READY, branch task-304 into main, BEHIND 4 main merges=clean. Bookkeeping only (status.json, epic state, post-mortem.json, inbox r020), committed by the merge itself.
- One step: `maestro-task-status.cjs merge 304-...md`. It is SANDBOX-BLOCKED from this session, so the user runs it with `!`. It merges with `--no-ff`, removes the worktree and branch, and runs verify unless the merged code is identical to 8171fa9f.
- Main has since moved to d8d2895f (task 286 landed). merge-plan still reports merges=clean, but the merged code differs from 8171fa9f, so `merge` runs the full verification again on the merged result.
