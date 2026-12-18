# Report r061: 345-a-sizing-says-whether-a-workflow-can-place-one-agent-in-several-steps-what-it-costs-and-whether-it-makes-the-routing-simpler-or-lighter-on-context.md

- Task: 345-a-sizing-says-whether-a-workflow-can-place-one-agent-in-several-steps-what-it-costs-and-whether-it-makes-the-routing-simpler-or-lighter-on-context.md
- Written: 2026-12-18T12:01:13.006Z

345 done (sizing, no code). Note: .claude/maestro-tasks/notes/345-sizing.md.
User's choice: option A, renamed fork reviewer-cold of reviewer (provenance record, synced); plugin patch in 346 so the channel write guard confines a fork by its template's name (today CHANNEL_ONLY_AGENTS is name-only, so reviewer-cold would be unconfined). Self-resume of reviewer-cold allowed, never the regular reviewer. Guard-diff check: project-only scripts/guard-diff-check.mjs reading .claude/skills/guard-design/guarded-files.txt.
346 amended to match (text, acceptance criteria, touched surfaces). 346 now adds a plugin patch bump and touches channel-write-guard.ts and maestro-workflow-drift.cjs, plus libs/mirrors.
Spun off 347 (sizing of a coded plan from the task's workflow), deliberately NOT linked to this epic (user's choice).
