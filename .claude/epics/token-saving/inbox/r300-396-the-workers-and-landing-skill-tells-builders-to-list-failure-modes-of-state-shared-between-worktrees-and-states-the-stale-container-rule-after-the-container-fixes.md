# Report r300: 396-the-workers-and-landing-skill-tells-builders-to-list-failure-modes-of-state-shared-between-worktrees-and-states-the-stale-container-rule-after-the-container-fixes.md

- Task: 396-the-workers-and-landing-skill-tells-builders-to-list-failure-modes-of-state-shared-between-worktrees-and-states-the-stale-container-rule-after-the-container-fixes.md
- Written: 2026-12-22T16:16:03.473Z
- From session: token-saving-396

Outcome: done. workers-and-landing SKILL.md gains the shared-state rule (388 example, two sentences, slightly over the ~50-token target) and the 391 stale-container stamp-copy bullet verbatim from notes/391-done-report.md, beside the 385 bullet; no existing bullet contradicted it. scribe-output/workers-and-landing.ast.json re-extracted and applied (code-graph extract + apply, concept stamped 3.46 -> 3.47); enriched.json unchanged (apply does not rewrite it; 6 unmatched enriched entries kept, prune not run).
Commit: 09ceff2d3d914d9c8ce789798067045908f29934 on task-396 (base 75ff9c1a).
Run on it: diff review only; no code changed, so no affected tests. full verification left to the landing.
Scope: no agent, plugin or plugin.json change; no version bump. The branch changes .claude/skills/**, so the merge needs the user's recorded answer (host-run-change).
Post-mortem: clean session, nothing recorded.
Suggested ticket changes: none.
