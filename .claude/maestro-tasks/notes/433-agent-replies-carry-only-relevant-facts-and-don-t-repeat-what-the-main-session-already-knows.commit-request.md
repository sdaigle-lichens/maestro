# 433 commit request

Commit on task-433 (base dcd39dbd), message:
`feat(maestro): agent replies carry only new, relevant facts (433)`

## Files
```
M .claude/agent-forks.json
 M .claude/agents/reviewer--cold-review.md
 M .claude/agents/test.md
 M .claude/maestro.json
 M .claude/reports/backend.md
 M .claude/reports/frontend.md
 M .claude/reports/scribe.md
 M .claude/reports/test.md
 M .claude/scripts/lib/maestro-report-defaults.cjs
 M .claude/scripts/lib/maestro-report-reconcile.cjs
 M .claude/skills/maestro-architecture/sub-concepts/handoff-contract.md
 M .claude/skills/maestro/SKILL.md
 M apps/maestro/.claude/skills/global-stores/SKILL.md
 M apps/maestro/src/core/report-defaults.ts
 M apps/maestro/test/core/report-defaults.test.ts
 M apps/maestro/test/core/report-seeds-reconcile-340.test.ts
 M apps/maestro/test/core/short-reply-425.test.ts
 M apps/maestro/test/core/test-known-gaps.test.ts
 M plugins/maestro/.claude-plugin/plugin.json
 M plugins/maestro/agents/refactor.md
 M plugins/maestro/agents/reviewer.md
 M plugins/maestro/scripts/lib/maestro-report-defaults.cjs
 M plugins/maestro/scripts/lib/maestro-report-reconcile.cjs
 M plugins/maestro/templates/maestro/SKILL.md
?? apps/maestro/test/core/reply-facts-433.test.ts
```

## Verified (on the uncommitted tree at dcd39dbd, after the host's refresh:runtime)
- vitest, 19 files (parity, reply-facts-433, every file using priorReportSeeds/PRIOR/knownBodies, orchestrator-template-commands, agent-sync, writing-style-415, report-once-428, short-reply-425, report-seeds-reconcile-340, report-defaults, test-known-gaps, install): 707 passed, 0 failed.
- `just typecheck` ok; `just check` and `just lint` ok (reviewer, round 2).
- Full verification left to the landing.

## Instruction growth per agent (bytes, agent file + injected seed vs 430; cap 300)
backend +7; frontend, mobile, infra +73; test +243 (seed +73, .claude/agents/test.md +170); scribe +196; reviewer +296; refactor +285; reviewer--cold-review +296.

## Notes
- Plugin version: 0.16.183, one bump.
- Host-run files changed: .claude/agents/**, .claude/skills/** (the merge needs the user's recorded answer).
- Not tested: the done-report size-check request (criterion 8); no test pins the +300 cap (measured above).
