# 433 manager review, round 1: direction brief

## Goal
Subagent final replies carry only facts that are new and useful to the main session: `result:` is one sentence, `checks:` lists only checks, a known failure or doubt is named in a few words, a found-fine point is not a doubt, and the full suite left to the landing is never mentioned. The orchestrator names known failures and open doubts in each dispatch prompt. The 500-character limit, its exemptions and handoff file shapes are unchanged.

## Deviations
- The project forks `.claude/agents/test.md` and `scribe.md` (named in Touches) and the builder agents' one-line reply notes in `plugins/maestro/agents/{backend,frontend,mobile,infra,test,scribe}.md` are unchanged. The builder says these agents get the rule from their injected reply format, and the one-liners have no room under their 200-character pin.
- `priorReportSeeds` now holds the 428 and 430 bodies. The pre-428 body was dropped, so an unedited pre-428 report no longer upgrades in one step (see Questions).
- `apps/maestro/.claude/skills/global-stores/SKILL.md` was also updated (not named in Touches).

## Decisions
- The format shipped by 430 is kept as an earlier default, so unedited projects get the new one on update and customized ones are kept.
- In both orchestrator files, the new dispatch-prompt sentence is merged with the existing builder test-fix sentence. Both files end up 1 character shorter and no size ceiling is raised.
- Reviewer +258 and refactor +266 characters, both under the 300 cap. The backend seed is at 2,051 of its 2,055 ceiling.

## Touches
report-defaults.ts (plus the generated report-defaults and report-reconcile libs); plugins/maestro/agents/{reviewer,refactor}.md; the plugin orchestrator template and .claude/skills/maestro/SKILL.md; .claude/reports/{backend,frontend,scribe,test}.md; the reviewer--cold-review fork and agent-forks.json; handoff-contract.md; tests: new reply-facts-433, plus short-reply-425, report-defaults, report-seeds-reconcile-340 and test-known-gaps updated; plugin.json bumped to 0.16.183.

## Sibling impact
Task 431 changes no reply rule (the ticket marks it parallel OK). Every later task in the token-saving epic works under the new reply rule and dispatch sentence.

## Questions
- Is dropping the pre-428 seed from the upgrade list acceptable, or should it stay?
- Known open item: 2 `parity.test.ts` mirror tests fail because `.claude/scripts/lib` is stale. Auto mode blocked `pnpm refresh:runtime`, which has to run on the host.
