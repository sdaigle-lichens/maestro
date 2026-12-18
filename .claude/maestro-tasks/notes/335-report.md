# 335 report: maestro agents, one-line descriptions and tighter bodies

Plugin version 0.16.109 -> 0.16.110 (patch). No other file or test pins the version (`rg 0.16.109` finds nothing else).

## 1. Sizes (characters), sorted by size before (description + body)

Description = the frontmatter `description:` value; body = everything after the frontmatter.

| Agent | Description before | Description after | Body before | Body after | Body change |
| --- | ---: | ---: | ---: | ---: | ---: |
| scribe | 138 | 138 | 9235 | 7659 | -1576 |
| plan-reviewer | 329 | 198 | 4918 | 5019 | 101 |
| reviewer | 137 | 129 | 4799 | 4064 | -735 |
| refactor | 176 | 171 | 4118 | 3301 | -817 |
| test | 122 | 122 | 2841 | 2383 | -458 |
| infra | 215 | 201 | 2159 | 1646 | -513 |
| mobile | 119 | 119 | 1413 | 1021 | -392 |
| backend | 107 | 107 | 1378 | 1003 | -375 |
| frontend | 121 | 121 | 1194 | 847 | -347 |
| **total** | 1464 | 1306 | 32055 | 26943 | -5112 |

plan-reviewer's body grows by 101 characters: the cuts are outweighed by one new paragraph that closes a contract gap with plan-review.md (section 3). Its description drops 131 characters and now names its caller.

Descriptions of backend, frontend, mobile, test and scribe were already two sentences and are unchanged on purpose (no rewording for its own sake). Only plan-reviewer is spawned by a skill alone; every other agent is also run directly or by the orchestrator, so none of them names a caller.

## 2. What was dropped, and where it still lives

### Descriptions

| Agent | Dropped from the description | Where it lives now / why safe |
| --- | --- | --- |
| plan-reviewer | "(an epic list or a batch of task drafts)" | Body, first paragraph. Safe: plan-review.md spawns it by explicit `subagent_type`, so nothing picks it by description. |
| plan-reviewer | "wrong assumptions, coverage gaps, missing dependencies, unjustified boundaries and parallel-safety overlaps" | Body, "What to check" (all five, plus four more). |
| plan-reviewer | "Writes no files" | Body: "this agent writes no files" (pinned by plan-reviewer-157). "read-only", "plan critic", "not a code architect", "not a designer" stay in the description. |
| infra | "Implements and verifies" wording, "in place of a separate test step" shortened to "in place of a test step" | Same meaning; every tool name kept. |
| refactor, reviewer | Rewording only ("Identifies"/"Conducts") | Every trigger noun kept (DRY violations, pattern drift, Refactoring Report, delegates; style, correctness, redundancy, requirement coverage). |

### Bodies (every agent that had them)

| Removed | Where it still lives / why safe |
| --- | --- |
| "You are the feature builder / quality analyst / documentation steward / QA engineer for the project" openers | Repeat the description and the heading. |
| "Loading a skill you end up not needing is cheap" (all agents) | Explanation only; the rule it supports, "when in doubt, load it", is kept. |
| "so the decision is auditable" (all agents) | Explanation only; "Report the triage in your output's `skillsTriage` field" is kept. |
| backend, mobile, infra: two-step numbered list "find relevant existing code / flag the missing skill content" | One sentence, same two rules. |

### Per agent

| Agent | Removed or merged | Where it still lives / why safe |
| --- | --- | --- |
| infra | Boundaries: "this agent only formats, validates, lints, and reports a plan/diff" | The verification paragraph says exactly this; the no-apply rule and its reason (a human approves every change) stay in Boundaries. |
| refactor | "When you are asked for a code refactor, audit the files using the following steps" | Section heading says it. |
| refactor | Boundaries "Will: verify the baseline state of the tests covering the audited files, not the full suite" | Moved to Workflow step 2 "Baseline", same wording of scope. |
| refactor | "### Severity" heading and "Classify each finding as one of" | The two severity bullets now sit right under the finding format they fill. |
| reviewer | "## Requirements" section (two questions) | Merged into Workflow step 2, both questions kept. |
| reviewer | Workflow steps 4 and 5 (verdict, handoff) | One step 4. |
| reviewer | "Will" list: read changed routes/services/models/utils/tests; run the checks and include output; issue a structured verdict with named responsible agents | Step 1 (what is audited), intro + step 3 (output), step 4 ("naming the responsible agent for each blocker"). Will Not list unchanged (pinned by reviewer-blocked-223). |
| scribe | "You do NOT touch application code (routes, services, models, utils, tests, migrations)" | Same list in Boundaries > Will Not. |
| scribe | Trigger 4 "New Pattern Flagged" | Merged into Trigger 2 ("Agent Correction or New Pattern"): same caller condition, same target (the benefiting agent), same Patterns section with title and minimal example, same confirm step. The refactor -> scribe edge "finding is a recurring pattern an agent should know going forward" lands on Trigger 2. |
| scribe | Trigger 1 "Called after a feature is merged" and "from the reviewer's report" | The shipped workflows run the scribe before landing, and the reviewer's report has no Scribe Handoff section: its fields come in the reviewer -> scribe handoff payload (`.claude/handoffs/reviewer/scribe.md`), which is what Trigger 1 now names. The list of fields and the "authoritative, do not re-scan code" rule are kept. |
| scribe | Boundaries "Will" list (AGENTS.md, docs/, agents/rules/skills, CHANGELOG) | Each is a Trigger 1 step (2, 3, 4, 5); CHANGELOG keeps "no dates" and "never create one". |
| scribe | Will Not "Rewrite entire sections — only targeted additions and corrections" | Rules > "Add, don't replace: targeted additions and corrections". |
| scribe | Last sentence of the Bash bullet ("A documentation steward that starts running the project's toolchain has stopped being one.") | Explanation; the rule (skill-named scripts and read-only git only; never build, test, install, package manager, migration or write outside `.claude/` and `docs/`) is kept verbatim. |
| scribe | "Ending your run" section | **Not changed**, byte for byte (it is the label contract and is pinned identical to this repo's `.claude/agents/scribe.md`). |
| test | Duplicated steps 4-5 of "New test" and "Bug fix" | One "Before handing off (both)" list, wording kept (`full suite: left to the landing`, run lint). |
| test | Will "Write and run tests" | The opening sentence. |
| plan-reviewer | "You check it against the repository as it actually is" as its own sentence; minor merges in step 2, 4 and the closing "Do not report" lines | Same content, fewer sentences. |

Added (not removed): plan-reviewer gets one paragraph for the fallback in plan-review.md where a fresh reviewer receives the earlier record (sketch, findings, positions) in one message: treat it as its own and answer the turn asked for. Before, the agent's step 1 said its first message never holds the plan, which a fallback findings turn contradicts.

## 3. Contract check per agent (against the text on this branch, with 278 merged)

| Agent | Calling skill / config | Check |
| --- | --- | --- |
| plan-reviewer | `plugins/maestro/skills/to-maestro-tasks/references/plan-review.md` | Spawned as `maestro:plan-reviewer` or `plan-reviewer` (description names to-maestro-tasks' plan review). First message = request verbatim, spec, Q/A, sibling task paths: matches step 1 and the "Overlapping idea with a sibling" check. Blind sketch headings **Outline** / **Main risks**: unchanged. Findings `F<n>` numbered from the ID the message names: matches "IDs are unique for the whole planning run". Response turn `maintained` / `withdrawn` / `changed` against the planner's `agree` / `disagree` / `partly`: unchanged. User words verbatim and outranking: kept. Continue (updated draft, IDs kept) = step 4; Fresh (new reviewer, sketch first, numbering continues) = steps 1-2 plus the start ID. Fallback without SendMessage: now covered by the new paragraph. Ends `Findings: <count>`, no `HANDOFF:`, no channel file: unchanged (hooks never judge it, plan-reviewer-157). |
| scribe | `.claude/maestro.json` edges, `SCRIBE_TEST_FOLLOWUP_LABEL`, `SCRIBE_BUILDER_PARTIAL_LABEL`, report seed | "Ending your run" unchanged byte for byte: `HANDOFF: success`, `HANDOFF: test change needed that scribe cannot make`, `HANDOFF: PARTIAL: a code change or published plugin doc the scribe may not make` (with the per-builder `(backend)` / `(frontend)` variants in maestro.json: "copy the one that names the builder"), bare `HANDOFF: partial` only without the route, `SKILL_GAPS_HANDLED:` before the label, "at most once per task". Identical to the mirror `.claude/agents/scribe.md` (scribe-ending-rule-239, orchestrator-robustness). Trigger 1 inputs match the reviewer -> scribe payload fields. |
| test | maestro.json edges into and out of test, backend -> test payload | Body names no label (all injected), so no label can drift. Channel payload rule, resume-to-write rule, `full suite: left to the landing`, the FAIL-on-later-step rule: unchanged. |
| reviewer | maestro.json reviewer edges, test -> reviewer payload | `SUCCESS \| FAIL \| BLOCKED`, BLOCKED -> `HANDOFF: blocked`, coverage independence (`test_origin.independent`, `acceptance_coverage`), `verified_tree` citing, literal `tools.Bash`: unchanged. |
| refactor | maestro.json refactor edges | Writes only channel files; delegation by injected conditions; payload goes to the channel file, not the JSON block: unchanged. |
| backend, frontend, mobile, infra | orchestrator dispatch | No labels in the body; Boundaries unchanged in substance. |

## 4. Changed test assertions

None. Every test that reads `plugins/maestro/agents/*` passes unchanged: agent-descriptions, scribe-ending-rule-239, plan-reviewer-157, reviewer-blocked-223, final-stop-203, merge-trust-288, help-surface, report-defaults, orchestrator-robustness, code-graph-plugin, agent-fork, agent-fork-rule-move-cli, discovery, agent-types, agent-project-tags, agent-sync, scribe-test-route-227, test-hints-155 (18 files, 452 tests). final-stop-203, merge-trust-288, help-surface and report-defaults do not read the plugin's agent files at all.

## Notes

- This repo's own forks `.claude/agents/scribe.md` and `.claude/agents/test.md` (tracked in `.claude/agent-forks.json`) were not touched: they are project-owned. After the bump, `maestro-update` will report them behind their template; the pinned "Ending your run" section is still identical.
- No `plugin-entries/*.ts` or plugin script changed, so `pnpm refresh:runtime` and the parity test are not needed for this change.
