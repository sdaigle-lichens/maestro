# 335 manager review — direction brief (round 1)

## Goal
Shrink plugins/maestro/agents/*.md: short descriptions (one line naming the caller for skill-only agents), bodies without repetition, every rule kept; contracts with calling skills intact; patch bump. Full report: .claude/maestro-tasks/notes/335-report.md

## Deviations
- Descriptions of backend, frontend, mobile, test, scribe were already ≤2 sentences and are left unchanged (no rewording for its own sake). Only plan-reviewer is skill-only, so only it names its caller.
- plan-reviewer body grows +101 chars: one paragraph added to match 278's plan-review.md fallback turn (a fresh reviewer gets the earlier sketch, findings and positions in one message), which the old "first message never contains the plan" contradicted.
- Totals: bodies 32,055 → 26,943 chars (−16%), descriptions 1,464 → 1,306.

## Decisions
- scribe "Ending your run" section (HANDOFF labels; pinned byte-identical to the repo's .claude/agents/scribe.md) is untouched.
- scribe Trigger 4 (New Pattern Flagged) merged into Trigger 2; Trigger 1 now reads its input from the reviewer→scribe handoff payload rather than a non-existent "Scribe Handoff" report section.
- refactor baseline test run moved from Boundaries into Workflow step 2; test's duplicated end steps merged into one "Before handing off" list.
- No test assertion changed (18 test files reading the agents, 452 tests, pass).

## Touches
- plugins/maestro/agents/{backend,frontend,infra,mobile,plan-reviewer,refactor,reviewer,scribe,test}.md
- plugins/maestro/.claude-plugin/plugin.json (0.16.109 → 0.16.110)

## Sibling impact
- plugin.json version is shared: any sibling landing after this rebumps from 0.16.110.
- Contract re-checked against 278's plan-review.md (merged on this base).

## Questions
- This repo's own forks .claude/agents/scribe.md and .claude/agents/test.md were not updated (project-owned). maestro-update will flag them as behind the template. Leave them for a separate ticket, or bring them in line here?

## Proposed commit (commit stop)

On branch task-335, current HEAD 70ed6f8ccb9f631eb7e7c29744bdb865a88e0bf8 (base, no task commit yet). Files staged by path: plugins/maestro/.claude-plugin/plugin.json and the nine plugins/maestro/agents/*.md.

```
feat(maestro): one-line agent descriptions and tighter agent bodies (task 335)

Shorten plugins/maestro/agents/*.md: plan-reviewer gets a one-line
description naming its caller (to-maestro-tasks plan review); bodies lose
repetition and explanation while keeping every rule. scribe's ending
section (HANDOFF labels) is unchanged; plan-reviewer now covers 278's
plan-review.md fresh-reviewer fallback. Bodies 32,055 -> 26,943 chars.
Plugin version 0.16.109 -> 0.16.110.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Verified
- Commit: uncommitted work on 70ed6f8ccb9f631eb7e7c29744bdb865a88e0bf8. Run on it: 20 agent-reading test files, 608 passed / 5 skipped / 0 failed (@test); reviewer's own run 7 files / 173 passed; parity.test.ts 44 passed; just typecheck pass; just check pass.
- full verification left to the landing (the tested run of the merge turn).
- Repo forks .claude/agents/scribe.md and test.md left untouched per manager direction; they are now behind the plugin template (separate ticket for the user).
