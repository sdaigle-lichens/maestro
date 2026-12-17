# Manager review brief: 333 (round 1)

## Goal
Shrink the text every /maestro task run loads: the land-the-task and land-the-task-with-pr bodies, the orchestrator template body (STEPS and PRINCIPLES), and the rendered HANDOFFS format. Keep every rule, landing step, approval gate, edge case and branch.

## Deviations
- HANDOFFS is now a list (`- <workflow>: <success path>`) instead of a markdown table. That changes the rendered format, which the ticket allows. A project rendered by an older version shows as out of step until `/maestro-update` re-renders it.
- land-the-task's worktree-teardown section moved word for word into `references/worktree-teardown.md`. The body says exactly when to read it, and it keeps the rules every run needs: never in a container, a failure never blocks the merge, and the exact `!` rerun command.

## Decisions
- Sizes (characters in the body): land-the-task 29798→24704, land-the-task-with-pr 7192→6564, template 49749→41430, HANDOFFS region 583→514. The rendered orchestrator is estimated at 50883→42496 once refreshed.
- Frontmatter is untouched (task 278 owns it).
- Wording that tests or the review gate pin (the Commit/Merge/Push question shape, the human-review placement clauses, the Step 3 guidance terms, the pins from tasks 189/201/203/212/262/298/303/304) is kept as it is. No test was loosened to allow a cut.
- Only the assertions about the HANDOFFS format changed (real-project, save, workflow-spec-cli, and the legacy renderer fixture).
- Plugin version 0.16.108 → 0.16.109 (patch).
- The full list of removals and of items deliberately kept is in .claude/maestro-tasks/notes/333-report.md.

## Touches
plugins/maestro/skills/land-the-task/SKILL.md (+ references/worktree-teardown.md), plugins/maestro/skills/land-the-task-with-pr/SKILL.md, plugins/maestro/templates/maestro/SKILL.md, plugins/maestro/scripts/maestro-render-orchestrator.cjs, apps/maestro/src/core/render.ts, test/core/{real-project,save,workflow-spec-cli}.test.ts, test/core/fixtures/legacy/maestro-render-orchestrator.cjs, plugins/maestro/.claude-plugin/plugin.json.

## Sibling impact
- Shares the .claude/scripts mirrors and .claude/skills/maestro with 278, 336, 330 and 331; whichever merges later rebases and reruns `pnpm refresh:runtime`.
- The template file is also touched by 278 (frontmatter only), which merges first.
- Shares landing-test pins with 332, which merges after this task.

## Proposed commit (commit stop)
Base and HEAD before commit: 752334099f870f993815c0f6a3c5baf68ea1792a. Files (36 paths): .claude/maestro.json, .claude/scripts/maestro-render-orchestrator.cjs, .claude/skills/installing-maestro/SKILL.md, .claude/skills/installing-maestro/sub-concepts/staleness.md, .claude/skills/installing-maestro/sub-concepts/two-implementations.md, .claude/skills/maestro-architecture/SKILL.md, .claude/skills/maestro-architecture/sub-concepts/session-state.md, .claude/skills/maestro/SKILL.md, .claude/skills/task-queue/SKILL.md, .claude/skills/task-queue/sub-concepts/landing.md, .claude/skills/updating-maestro/SKILL.md, apps/maestro/.claude/skills/maestro-config-model/SKILL.md, apps/maestro/.claude/skills/maestro-config-model/sub-concepts/workflows-slice.md, apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md, apps/maestro/.claude/skills/rule-view/SKILL.md, apps/maestro/.claude/skills/workflow-view/SKILL.md, apps/maestro/src/core/render.ts, apps/maestro/test/core/fixtures/legacy/maestro-render-orchestrator.cjs, apps/maestro/test/core/real-project.test.ts, apps/maestro/test/core/save.test.ts, apps/maestro/test/core/workflow-spec-cli.test.ts, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/lib/maestro-rule-move.cjs, plugins/maestro/scripts/maestro-render-orchestrator.cjs, plugins/maestro/skills/land-the-task-with-pr/SKILL.md, plugins/maestro/skills/land-the-task/SKILL.md, plugins/maestro/templates/maestro/SKILL.md, scribe-output/installing-maestro.ast.json, scribe-output/maestro-architecture.ast.json, scribe-output/maestro-config-model.ast.json, scribe-output/plugin-libs-parity.ast.json, scribe-output/rule-view.ast.json, scribe-output/updating-maestro.ast.json, scribe-output/workflow-view.ast.json, apps/maestro/test/core/landing-references-link-333.test.ts, plugins/maestro/skills/land-the-task/references/

```
refactor(maestro): shorter land-the-task skills and orchestrator body (task 333)

Shrink land-the-task (worktree teardown moved to references/), land-the-task-with-pr
and the orchestrator template; render HANDOFFS as a list instead of a table. Every rule,
landing step, approval gate and branch kept. Plugin 0.16.108 -> 0.16.109.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Verified on the working tree: after both host refreshes, parity, orchestrator-template-commands and final-stop-203 pass (94/94). The landing/orchestrator wording groups pass (101 + 468 with 1 skipped + 847), as do typecheck and lint of the changed files. Full verification left to the landing (the tested run of the merge turn).
Note: the branch changes host-run files (.claude/skills/**, .claude/scripts/**, .claude/maestro.json), so the merge needs the user's recorded answer (host-run-change).

## Proposed commit 2 (commit stop, requested by the user)
HEAD before commit: 5a715cd28e6e670f0d8b201624c1cf5adf4f487f. File: plugins/maestro/skills/land-the-task/references/worktree-teardown.md (3628 -> 3186 chars; every rule kept, re-reviewed).

```
refactor(maestro): shorten land-the-task worktree-teardown reference (task 333)

Same rules in fewer words: 3628 -> 3186 characters.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Verified: landing-references-link-333, worktree-teardown-284 and parity pass (153/153); pinned-refusal-289 and finish-worker-exempt-330 also pass. Full verification left to the landing.

## Questions
- Is changing HANDOFFS from a table to a list acceptable within "the format of the HANDOFFS table", given that existing projects show as out of step until `/maestro-update`?
- Host step still needed before @test: `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-333 refresh:runtime`. Until then, the parity test and three other tests that compare against the copies under .claude/ fail, as expected.
