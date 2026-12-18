# The maestro-manager skill is shorter in description and body without losing any rule or edge case

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Shrink the maestro-manager skill (one 93 KB SKILL.md, loaded for the whole life of every manager session). Its description: one or two sentences plus 'Use when...', and it must keep the lone-task trigger task 235 adds. Its body: remove repetition, history and explanation that changes no decision; keep every rule, edge case, command and branch the manager follows, including the wording 235 and 330 add. Branches a manager rarely takes may move into a new references/ file loaded on demand, provided SKILL.md says exactly when to read it. Plugin markdown, updates to tests that pin manager wording (only where the guarded rule survives), plugin version bump (patch).

## Acceptance criteria

- [ ] The report has a before/after character size table for the description, the SKILL.md body and any new reference file, plus the size a typical manager session now loads
- [ ] The description keeps the epic and lone-task triggers; the report lists every trigger phrase dropped
- [ ] The report lists every instruction removed with where it still lives or why it is safe to drop, and every item deliberately not cut with the reason
- [ ] Every test pinning manager wording still passes; any changed assertion is listed with the rule it guards and where that rule now lives
- [ ] plugins/maestro/.claude-plugin/plugin.json version is bumped (patch)

## Touched surfaces

- plugins/maestro/skills/maestro-manager/SKILL.md (frontmatter and body), possibly a new references/ file
- Tests pinning manager wording: approvals-in-manager-caveat-194, epic-wording-201, epic-doorbell-247, manager-spawn-251-skill, manager-question-gate-266-qa, manager-blocked-report-304, manager-approval-177, approval-guard-221, approval-guard-326; shared with 333: landing-guards-182-qa, merge-turn-297, pr-skill-docs-193, landing-212 (merge order 333 then this task, this task rebases and reruns them)
- Starts after 235 and 330 land (both edit this skill)
- plugins/maestro/.claude-plugin/plugin.json (version, shared)

## Blocked by

- `235-the-maestro-manager-can-manage-a-lone-task-that-belongs-to-no-epic.md`
- `330-the-epic-manager-lands-and-cleans-up-a-merged-docker-worker-itself-so-the-user-is-asked-only-for-the-approvals-that-need-them.md`
