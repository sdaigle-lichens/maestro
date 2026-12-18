# Report r046: 332-the-maestro-manager-skill-is-shorter-in-description-and-body-without-losing-any-rule-or-edge-case.md

- Task: 332-the-maestro-manager-skill-is-shorter-in-description-and-body-without-losing-any-rule-or-edge-case.md
- Written: 2026-12-18T00:53:53.129Z
- From session: token-saving-332

Outcome: done. The maestro-manager skill is shorter with no rule lost. SKILL.md went from 97,818 to 78,078 characters and the description from 890 to 501. Five rarely used branches moved to references/, each with an exact read condition in SKILL.md. Following your m009 note, user-only rules, the approval sequence and pinned sandbox-exempt forms stay in SKILL.md. Plugin version: 0.16.112 -> 0.16.113 (patch).
Commit: 919dca2b6a74e41a856194e7f4f76843fd450083 on task-332 (base a7cd1840).
Run on it: the 21 manager-wording test files (396 passed, 1 skipped, 0 failed); just check passed. No test assertion changed. Full verification left to the landing (the tested run in the merge turn).
Report: .claude/maestro-tasks/notes/332-manager-skill-shrink-report.md. Review file: /Users/samueldaigle/Documents/gits/maestro/.claude/maestro-tasks/332-the-maestro-manager-skill-is-shorter-in-description-and-body-without-losing-any-rule-or-edge-case.review.md.
Findings: reviewer round 1 failed because the worker-image command form had moved only to references/docker-workers.md, against m009 (2). Backend restored it, along with the GUARDRAILS_PNPM_STORE, advance-branch NOT granted, worktree-add, token-step, post-mortem and closed-manager rules. Round 2 passed.
Version for the merge turn: bump patch above whatever the default branch holds then (340 and 337 also target 0.16.113).
Post-mortem: none recorded. The one review loop was a small, contained fix.
Suggested follow-up ticket (from scribe): record a skill-authoring convention in .claude/skills (updating-maestro or the create-skill/cleanup-skill guidance). A references/ file holds only rarely used detail; user-only rules, approval steps and pinned sandbox-exempt command forms stay in SKILL.md.
Note: inbox report r044 is empty, filed by mistake from my script; r045 was the real commit approval request.
