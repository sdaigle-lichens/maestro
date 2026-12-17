# Report r006: 278-the-maestro-plugin-loads-less-context-into-every-session-shorter-skill-agent-and-mcp-descriptions-mcp-instructions-sent-only-when-relevant-tighter-project-rules.md

- Task: 278-the-maestro-plugin-loads-less-context-into-every-session-shorter-skill-agent-and-mcp-descriptions-mcp-instructions-sent-only-when-relevant-tighter-project-rules.md
- Written: 2026-12-17T20:42:55.441Z
- From session: token-saving-278

Done report: 278-the-maestro-plugin-loads-less-context-into-every-session-shorter-skill-agent-and-mcp-descriptions-mcp-instructions-sent-only-when-relevant-tighter-project-rules.md

Outcome: all acceptance criteria met except the full verification, which is left to the landing.
Commit: f104fa1d3dd97a1287dd218a707884794699b399 on task-278 (base 752334099f87).
Run on it: parity.test.ts 44/44 green after the host's refresh:runtime; the affected tests (install, skill-regions-description, plan-reviewer-157, help-surface, manager-send-wording-326, refresh-runtime-script) 187/187 green; just typecheck ok; eslint and prettier clean on the changed code (reviewer, round 1). The broader set affected by the change (103 files) was 2739 passed, 2 failed before the refresh, both from the stale parity mirror, now fixed. Full verification left to the landing (the merge turn's tested run).

What changed:
- 17 skill descriptions plus the orchestrator template's: 8258 -> 4912 chars. maestro-manager, maestro-install and maestro-uninstall untouched.
- PRIOR_ORCHESTRATOR_DESCRIPTIONS + syncOrchestratorDescription (skill-regions.ts), used by install.ts, maestro-install.js and installStatus. 3 earlier descriptions known. Tests: install.test.ts (3 cases) and the new skill-regions-description.test.ts (20 cases).
- The in-scope bodies and references tightened without dropping any rule. This repo's .claude/skills/maestro/SKILL.md carries the new description. Plugin version 0.16.109.
- Developer skills updated: updating-maestro (frontmatter-trap), installing-maestro, plugin-libs-parity.
Full report (size tables, dropped triggers, removed text with where it still lives, items deliberately not cut): /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/notes/278-report.md

Findings: the reviewer caught one rule-changing edit in to-maestro-tasks Step 2; it is restored and passed re-review. The description sync handles single-line YAML descriptions only (all shipped ones are single-line).
Post-mortem items: p007 (a lossy dedup when tightening skill text), p008 (the builder delegated text edits to generic helpers), p009 (mark-task-done recorded as a plan step).
Suggested ticket changes: 333 must add the currently shipped orchestrator description to PRIOR_ORCHESTRATOR_DESCRIPTIONS if it changes the template description. 335 re-checks plan-review.md against plan-reviewer.md (consistent at this commit).
Landing notes: the project's version rule is a patch bump of plugins/maestro/.claude-plugin/plugin.json, re-bumped from the default branch if a sibling merged first. The branch changes host-run files (.claude/scripts/lib mirror, .claude/skills/**, .claude/maestro.json runtimeVersion, plugin source), so the merge needs the user's recorded answer. A conflict in libs or mirrors is resolved with refresh:runtime plus the parity test, never by hand-merging.
