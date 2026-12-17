# The maestro install, update and uninstall skills are tightened without losing any path

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Shrink the bodies and references/ of maestro-install, maestro-update and maestro-uninstall (about 77 KB of SKILL.md plus large references such as herdr and sandbox): remove repetition and explanation that changes no decision; keep every install, upgrade, migration and removal path, user prompt and edge case. Rarely taken branches may move into a references/ file loaded on demand, provided the skill says exactly when to read it. Not the frontmatter (278). Plugin markdown, updates to tests that pin this wording (only where the guarded rule survives), plugin version bump (patch).

## Acceptance criteria

- [ ] The report has a before/after character size table per file touched
- [ ] The report lists every instruction removed with where it still lives or why it is safe to drop, and every item deliberately not cut with the reason
- [ ] No install, update or uninstall path, user prompt or edge case is lost
- [ ] Tests pinning this wording pass; any changed assertion is listed with the rule it guards
- [ ] plugins/maestro/.claude-plugin/plugin.json version is bumped (patch)

## Touched surfaces

- plugins/maestro/skills/maestro-install, maestro-update, maestro-uninstall (bodies and references/)
- Tests that read these skills' text (the worker lists the ones it edits in its report)
- Same files as 278 (maestro-update frontmatter): merge order 278 first, this task rebases
- plugins/maestro/.claude-plugin/plugin.json (version, shared)

## Blocked by

None — can start immediately
