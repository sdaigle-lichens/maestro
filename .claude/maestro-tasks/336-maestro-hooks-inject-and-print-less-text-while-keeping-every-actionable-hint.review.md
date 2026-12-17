# Task 336 — manager review brief (round 1)

## Goal
Shrink the text the maestro plugin's hooks inject and print, keeping every denial's "do this instead" hint; audit with a before/after table sorted by size × frequency; old default seeds upgrade to the shorter text; patch version bump.

## Deviations
- Report seeds (report-defaults) were NOT shortened: backend/test/scribe each carry up to nine prior bodies installers must keep recognising, so the builder judged the cut too risky. Only builder->test handoff seeds were shortened.
- Approval guard, secret guard and the review/question/hand-back gate denials were left as they are (security-sensitive wording); listed as "not cut" in the audit.
- The seed-upgrade test is left to @test (builder verified it by hand: a pre-336 store row reads back as the new body at version 2).

## Decisions
- Biggest savings go to SubagentStart (fires on every subagent): worktree/Docker notes, routing boilerplate, payload and test-hint headers, skill-list prose; a handoff shape shared by several routes is printed once.
- Old handoff seed bodies go first in PRIOR_SEEDS; infra/test gains its first PRIOR_SEEDS entry.
- Four write-guard denials (channel-write-guard, worktree-write-guard) cut 30–50%, each still naming the alternative.
- Plugin 0.16.109 -> 0.16.110 (patch).

## Touches
- apps/maestro/src/core: handoff-seeds.ts, handoff-payload.ts, channel-write-guard.ts, worktree-write-guard.ts
- plugins/maestro/scripts: maestro-inject-agent-context.js, maestro-step0.js, maestro-validate-tasks.js, maestro-post-mortem-context.js
- plugins/maestro/scripts/lib/*.cjs (rebuilt), plugins/maestro/.claude-plugin/plugin.json
- tests: test-hints-155.test.ts, runtime-version-and-payload.test.ts
- Audit: .claude/maestro-tasks/notes/336-hook-text-audit.md (in the task worktree)

## Sibling impact
Shares plugins/maestro/scripts/lib/*.cjs, .claude/scripts mirrors and plugin.json version with 278 (landed) and 333; the later merge rebases and reruns pnpm refresh:runtime. Needs `pnpm refresh:runtime` on the host before the parity test passes.

## Questions
- Is leaving the report seeds and the approval/secret guard denials uncut acceptable for this ticket, or should a follow-up ticket cover them?

## Verified
Work uncommitted on task-336 (base 70ed6f8ccb9f631eb7e7c29744bdb865a88e0bf8); after the host's pnpm refresh:runtime: parity.test.ts plus 10 affected test files 309/309 passed, just typecheck passed; lint and Prettier passed in the reviewer step. Full verification left to the landing.

## Proposed commit (commit stop)
Files (28): .claude/maestro.json, .claude/scripts/lib/maestro-handoff-defaults.cjs, .claude/scripts/lib/maestro-session.cjs, .claude/scripts/maestro-inject-agent-context.cjs, .claude/scripts/maestro-post-mortem-context.cjs, .claude/scripts/maestro-step0.cjs, .claude/scripts/maestro-validate-tasks.cjs, .claude/skills/maestro-architecture/sub-concepts/handoff-contract.md, .claude/skills/maestro-architecture/sub-concepts/hooks.md, apps/maestro/.claude/skills/global-stores/SKILL.md, apps/maestro/.claude/skills/global-stores/sub-concepts/handoff-defaults.md, apps/maestro/src/core/channel-write-guard.ts, apps/maestro/src/core/handoff-payload.ts, apps/maestro/src/core/handoff-seeds.ts, apps/maestro/src/core/worktree-write-guard.ts, apps/maestro/test/core/runtime-version-and-payload.test.ts, apps/maestro/test/core/test-hints-155.test.ts, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/lib/maestro-handoff-defaults.cjs, plugins/maestro/scripts/lib/maestro-session.cjs, plugins/maestro/scripts/maestro-inject-agent-context.js, plugins/maestro/scripts/maestro-post-mortem-context.js, plugins/maestro/scripts/maestro-step0.js, plugins/maestro/scripts/maestro-validate-tasks.js, scribe-output/global-stores.ast.json, scribe-output/maestro-architecture.ast.json, .claude/maestro-tasks/notes/336-hook-text-audit.md, apps/maestro/test/core/hint-text-336.test.ts

```
feat(maestro): hooks inject and print less text, keeping every actionable hint (task 336)

Shorter SubagentStart context (worktree and Docker notes, routing block,
payload and test-hint headers, skill lists; a route shape shared by several
routes is printed once), Step 0, post-mortem and task-check text, and four
write-guard denials, each still naming what to do instead. Shorter
builder->test handoff seeds; the old bodies lead PRIOR_SEEDS (infra/test gets
its first entry) so saved copies upgrade. Audit with before/after sizes in
.claude/maestro-tasks/notes/336-hook-text-audit.md. Report seeds and the
approval, secret, review, question and hand-back denials stay uncut by the
agreed scope. Libs rebuilt, mirrors refreshed, plugin 0.16.110.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge plan (merge stop, merge turn)
Commit 2cdfa10611a7d74ac4c9b3bb6320304c19d3b108 on task-336 = 03dfded7 (approved work) + merge of handed base 34e95a600bf8e5e22c59795db01a2a275a620604; only conflict scribe-output/maestro-architecture.ast.json extracted_at (kept the later stamp); plugin.json and .claude/maestro.json runtimeVersion bumped to 0.16.111 (main was 0.16.110 from 335). Libs rebuilt with just plugin-libs: unchanged, parity 44/44.
tested: pnpm verify exited 0 on 2cdfa10611a7d74ac4c9b3bb6320304c19d3b108 containing 34e95a60, recorded GREEN. Full verification green on it.
Host-run files changed (user's recorded answer needed): .claude/scripts/**, .claude/skills/**, .claude/maestro.json.
