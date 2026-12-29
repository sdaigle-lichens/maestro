# Commit request: 438, on task-438 over dc50acac

This needs the user: it changes agents, skills and rules.

## Proposed message
feat(maestro): the test agent owns every test; just affected-tests finds and runs a change's tests (438)

- Builders list the tests their change breaks in the brokenTests field of the @test payload, grouped by old rule and new rule. The reply gives only the count.
- A failure a builder can't explain is its own defect to fix.
- With no test step in the workflow, the builder fixes the tests it breaks.
- The test agent shows that its new tests fail on the old code when a ticket asks for a failing test first.
- New repo script scripts/affected-tests.mjs and the recipe just affected-tests. It selects tests by imports, by changed message or command text, and from a fixed guard list. It exits 2 with INCOMPLETE when it can't work out the selection.
- Handoff seed history updated; generated copies rebuilt; plugin version 0.16.185.

## Files (all 35 in git status; staged by path)
- Plugin: agents backend, frontend, infra, mobile and test; templates/maestro/SKILL.md; plugin.json; scripts/lib (generated-agents, handoff-defaults, rule-move, session).
- Source and tests: apps/maestro/src/core/handoff-seeds.ts. Tests: hint-text-336, reply-facts-433 and test-hints-155 adapted; new affected-tests-438 and builder-tests-438.
- Repo: scripts/affected-tests.mjs and justfile.
- Project rules, agents and skills: .claude/rules (use-just-commands, auto-lint-format), .claude/agents/test.md, and these skills: maestro-review-checklist, task-queue landing, maestro-architecture handoff-contract. Also apps/maestro/.claude/rules/use-just-commands.md and the fast-test-suite skill.
- From the host refresh: .claude/scripts/lib (3 files), .claude/skills/maestro/SKILL.md and .claude/handoffs/{backend,frontend}/test.md, which add the 438 brokenTests field. .claude/agent-forks.json and .claude/maestro.json only move the version from 0.16.184 to 0.16.185. All belong to 438 or the refresh; nothing is dropped.

## Verified
- Tree before commit, base dc50acac: just affected-tests passed (222 files: 4871 passed, 0 failed, 9 skipped).
- The reviewer ran just lint, just check, just typecheck and just test: all green.
- Full verification is left to the landing (the tested run in the merge turn).

## Notes
- No project workflow has a builder without a test step. The only shipped one is the infra-only profile's default.
- The 426, p030 and p118 replays select every missed file.
- No test covers the recipe's run-mode FAIL and success lines.
