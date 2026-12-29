# Manager review, round 1: task 430

## Goal
The 500-character reply limit no longer counts doubts, failures, and failed or skipped checks. Each takes one short line, and only when it could change a decision. A failed or skipped check is always named. The refused-write and blocked/unrouted-partial exceptions stay.

## Deviations
- AGENT_STYLE was shortened to fit its 400-character limit (now 397). Both SKILL.md copies match.
- report-once-428 test: the bound on an agent line was raised from 200 to 220 characters.
- The JSON-era report bodies and their helpers were removed from report-defaults.ts. Priors per agent are now [pre-428, 428].
- No new test for "an unedited 428 copy upgrades". The existing priorReportSeeds loops (report-defaults, report-seeds-reconcile-340) now cover the 428 body. @test to confirm or add one.

## Decisions
- One shared wording: the new export REPLY_LIMIT_EXEMPT in writing-style.ts, reused through replyFormatWith in report-defaults.ts.
- .claude/reports/{backend,scribe,test}.md are project-customized copies. Their limit sentences were edited in place, and the syncedFrom hashes were left as they are (as 428 did).
- The .claude/scripts/lib mirrors were not touched (manager direction). The host refresh:runtime updates them.

## Touches
apps/maestro/src/core/writing-style.ts, report-defaults.ts; plugins/maestro/agents/*.md; .claude/agents/{test,scribe,reviewer--cold-review}.md; .claude/reports/*.md; plugins/maestro/templates/maestro/SKILL.md + rendered .claude/skills/maestro/SKILL.md; .claude/agent-forks.json; .claude/maestro.json runtimeVersion; plugin.json 0.16.180; generated plugin libs; tests short-reply-425, writing-style-415, report-once-428, report-defaults. Docs (handoff-contract.md) are the scribe's step.

## Sibling impact
Overlaps with 427 and 429 on plugin.json, the generated libs and the mirrors. Whichever merges second bumps the version and rebuilds.

## Questions
None. Parity test: 2 mirror tests are expected to fail until the host runs refresh:runtime (the request will be sent when the work is done).
