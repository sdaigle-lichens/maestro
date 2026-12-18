# 332 — manager review brief (round 1)

## Goal
Shrink plugins/maestro/skills/maestro-manager/SKILL.md (description and body) with no rule, edge case, command or branch lost; rare branches may move to references/ with an exact read condition.

## Deviations
- Description gained a lone-task trigger ("manage a lone task by its number or file"): 235 added the body section but never a trigger, and the ticket requires the description to keep it.
- Description dropped "offers maestro-post-mortem": it contradicted the body, which says never to offer it for a worker's items (the body rule is unchanged).

## Decisions
- SKILL.md: 97,818 -> 76,784 chars; description 890 -> 501 chars.
- Five rare branches moved to references/, each with an exact read condition in SKILL.md: host-worktree.md (prepare prints NOT ready / NOT copied / STOP: / advance-branch NOT granted / a ! line, or a commit can't move the branch), docker-workers.md (launcher setup/image messages, Docker setup questions, "out of date in this container"), approval-guard-limits.md (user asks how far to trust the guard), post-mortem-review.md (user asks to review post-mortem items), closed-manager.md (a --needs-reply note went to a manager not in ListAgents).
- The maestro-epic.cjs full path (36 occurrences) is defined once at the top; the pinned `send` line keeps the full path.
- No test assertion changed. Patch bump 0.16.112 -> 0.16.113. No scripts/lib change, so no refresh:runtime.

## Touches
- plugins/maestro/skills/maestro-manager/SKILL.md
- plugins/maestro/skills/maestro-manager/references/ (5 new files)
- plugins/maestro/.claude-plugin/plugin.json (version)
- Report: .claude/maestro-tasks/notes/332-manager-skill-shrink-report.md

## Sibling impact
- Every running manager session loads less text. Managers are told to read a references/ file only on its named trigger.
- Shared pin tests with 333 (landing-guards-182-qa, merge-turn-297, pr-skill-docs-193, landing-212) are unchanged and pass. 333 has already landed.

## Questions
- Is dropping "offers maestro-post-mortem" from the description acceptable, given that it contradicted the body?

## Verified
Uncommitted working tree on task-332. 21 manager-wording test files: 396 passed, 1 skipped; `pnpm --filter maestro check` and `just check` pass. Full verification left to the landing.

## Proposed commit (commit stop)
Staged by path: plugins/maestro/skills/maestro-manager/SKILL.md, plugins/maestro/skills/maestro-manager/references/ (5 files), plugins/maestro/.claude-plugin/plugin.json

```
docs(maestro-manager): shrink the manager skill without losing a rule (task 332)

SKILL.md 97,818 -> 78,078 chars, description 890 -> 501. Five rare branches move
to references/ with exact read conditions; user-only rules, the approval sequence
and pinned sandbox-exempt forms stay in SKILL.md. Plugin version 0.16.112 -> 0.16.113.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Verified (round 2)
Uncommitted tree on task-332 (base a7cd1840). The 21 manager-wording test files pass (396 passed, 1 skipped; reviewer's own run). `just check` passes. Reviewer round 2: SUCCESS. Full verification is left to the landing (the tested run in the merge turn).
