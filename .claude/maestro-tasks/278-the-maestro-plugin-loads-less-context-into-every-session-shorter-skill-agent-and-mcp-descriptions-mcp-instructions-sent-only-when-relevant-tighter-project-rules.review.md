# Task 278: direction brief (manager review, round 1)

## Goal
Make the maestro plugin's skills cost less context. (a) Shorter frontmatter descriptions ("what + Use when"). (b) Install/update replace the orchestrator description when it still equals a known earlier template description. (c) Tighten the bodies of the smaller skills without dropping any rule.

## Deviations
- The tests for (b) are not written yet. The backend handed them to @test (PARTIAL edge); the next step writes them.
- Two descriptions got longer on purpose. confidence-check (75 -> 157) had no "Use when". The orchestrator template (226 -> 300) gained "not for ordinary coding requests" to stop over-triggering.
- land-the-task, land-the-task-with-pr and maestro-update had only their descriptions shortened. Their bodies were left alone because they are outside (c)'s list.

## Decisions
- Excluded: maestro-manager (owned by 332), maestro-install and maestro-uninstall (disable-model-invocation, so never loaded).
- PRIOR_ORCHESTRATOR_DESCRIPTIONS + syncOrchestratorDescription in skill-regions.ts, modelled on PRIOR_SEEDS. Three earlier descriptions are known: the shipped "start skills" one, this repo's "Step 1 gates" one, and an older one from git history. A description matching none of them is kept.
- Both installers (install.ts and plugin maestro-install.js) use it, and installStatus reports out-of-date when only the description is stale.
- Plugin version 0.16.108 -> 0.16.109 (patch).
- Totals: descriptions 8258 -> 4912 chars; bodies and references in scope 236602 -> 226649 chars.

## Touches
apps/maestro/src/core/skill-regions.ts, install.ts, index.ts, plugin-entries/maestro-skill-regions.ts; plugins/maestro/scripts/maestro-install.js; the generated lib maestro-skill-regions.cjs; 17 SKILL.md frontmatters and the template's; the bodies listed in (c); to-maestro-tasks/references/{epics,plan-review,plan-view}.md; plugin.json.
Full report: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/notes/278-report.md

## Sibling impact
- 333 and 334 edit the same skill files (frontmatter only here). This merges first; they rebase.
- 335 re-checks plan-review.md against agents/plan-reviewer.md. The backend confirmed they are still consistent.
- 333 must add the current shipped orchestrator description to PRIOR_ORCHESTRATOR_DESCRIPTIONS if it changes it.
- The shared lib and mirrors need `pnpm refresh:runtime` on the host before the parity test passes.

## Questions
None.

## Proposed commit (commit stop)

Base 752334099f870f993815c0f6a3c5baf68ea1792a (HEAD, uncommitted work). Files (all of `git status --short`):

```
M .claude/maestro.json
 M .claude/scripts/lib/maestro-skill-regions.cjs
 M .claude/skills/installing-maestro/SKILL.md
 M .claude/skills/maestro/SKILL.md
 M .claude/skills/updating-maestro/SKILL.md
 M .claude/skills/updating-maestro/sub-concepts/frontmatter-trap.md
 M apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md
 M apps/maestro/src/core/index.ts
 M apps/maestro/src/core/install.ts
 M apps/maestro/src/core/plugin-entries/maestro-skill-regions.ts
 M apps/maestro/src/core/skill-regions.ts
 M apps/maestro/test/core/install.test.ts
 M plugins/maestro/.claude-plugin/plugin.json
 M plugins/maestro/scripts/lib/maestro-skill-regions.cjs
 M plugins/maestro/scripts/maestro-install.js
 M plugins/maestro/skills/confidence-check/SKILL.md
 M plugins/maestro/skills/create-marketplace/SKILL.md
 M plugins/maestro/skills/create-plugin/SKILL.md
 M plugins/maestro/skills/create-skill/SKILL.md
 M plugins/maestro/skills/create-subagent/SKILL.md
 M plugins/maestro/skills/create-workflow/SKILL.md
 M plugins/maestro/skills/land-the-task-with-pr/SKILL.md
 M plugins/maestro/skills/land-the-task/SKILL.md
 M plugins/maestro/skills/maestro-help/SKILL.md
 M plugins/maestro/skills/maestro-post-mortem/SKILL.md
 M plugins/maestro/skills/maestro-team-meeting/SKILL.md
 M plugins/maestro/skills/maestro-update/SKILL.md
 M plugins/maestro/skills/manage-marketplace/SKILL.md
 M plugins/maestro/skills/to-maestro-tasks/SKILL.md
 M plugins/maestro/skills/to-maestro-tasks/references/epics.md
 M plugins/maestro/skills/to-maestro-tasks/references/plan-review.md
 M plugins/maestro/skills/to-maestro-tasks/references/plan-view.md
 M plugins/maestro/skills/update-skill-tags/SKILL.md
 M plugins/maestro/skills/update-workflow/SKILL.md
 M plugins/maestro/templates/maestro/SKILL.md
 M scribe-output/installing-maestro.ast.json
 M scribe-output/plugin-libs-parity.ast.json
 M scribe-output/updating-maestro.ast.json
?? apps/maestro/test/core/skill-regions-description.test.ts
```

Message:

```
fix(maestro): shorter skill descriptions, orchestrator description sync, tighter small-skill bodies (task 278)

- Shorten the frontmatter descriptions of 17 model-invocable maestro skills and of
  the orchestrator template to "what + Use when" (8258 -> 4912 chars); maestro-manager,
  maestro-install and maestro-uninstall untouched.
- Install/update move the orchestrator SKILL.md description forward when it equals a
  known earlier template description (PRIOR_ORCHESTRATOR_DESCRIPTIONS,
  syncOrchestratorDescription), keep a hand-edited one; installStatus reports it.
- Tighten bodies/references of to-maestro-tasks, maestro-team-meeting,
  maestro-post-mortem, create-*, update-*, manage-marketplace, maestro-help and
  confidence-check without dropping any rule.
- Tests for the description sync; plugin libs and runtime mirrors refreshed;
  developer skills updated; plugin 0.16.109.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Verified on the working tree: parity.test.ts 44/44 green after the host's refresh:runtime; affected tests (install, skill-regions-description, plan-reviewer-157, help-surface, manager-send-wording-326, refresh-runtime-script) 187/187 green; just typecheck ok. Full verification left to the landing (the merge turn's `tested` run).

## Merge plan (merge stop)

Merge task-278 at f104fa1d3dd97a1287dd218a707884794699b399 into the default branch on the host, through the host-side merge command (`maestro-task-status.cjs merge` prints it after approval). Merge turn: merged base 752334099f87 (already up to date); `tested` recorded GREEN for f104fa1d containing 752334099f87 (`pnpm verify` exit 0; log .claude/logs/verify-20261217T215453.log). Full verification green on it. The branch changes host-run files (.claude/scripts/lib mirror, .claude/skills/**, .claude/maestro.json, plugin source), so it needs the user's recorded answer. Version rule: plugin.json patch bump (0.16.109), re-bumped on the host if a sibling merged first.
