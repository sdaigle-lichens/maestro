# Task 257 — direction brief (manager review)

## Goal
maestro-update's own scripts (the sandbox-allow dry run and the installer) pass the PreToolUse approval guard from an ordinary session, without weakening what the guard protects.

## Deviations
- Beyond the epic-CLI precedent: for these two scripts the file run must also resolve to the shipped path itself (a byte-identical copy elsewhere is still judged by its text).
- Shipped copy is searched beside the guard, its parent, its lib folder, then the installed plugin's scripts folder (from the installed-plugins record), because the project-local guard copy has neither script beside it.
- --apply is not blocked by the guard (exemption is by file); it remains the user's to run via the settings permission and the skill's handoff, unchanged.

## Decisions
- Cause confirmed by reproducing both denials in a test first: sandbox-allow refused as 'command', installer refused as 'recorder'.
- Exemption = byte-identical to shipped copy AND at the shipped path; never by name alone.
- Patch bump to 0.16.29; maestro-update SKILL.md unchanged.

## Touches
- apps/maestro/src/core/approval-guard.ts
- apps/maestro/test/core/approval-guard-257.test.ts (new, 16 tests)
- plugins/maestro/scripts/lib/maestro-epic.cjs (generated)
- plugins/maestro/.claude-plugin/plugin.json
- .claude/skills/maestro-architecture/SKILL.md (guard paragraph)

## Sibling impact
Same guard code as tasks 241 (merged) and 255 (merges after this one: rebase + rebuild libs). Parity test fails until `pnpm refresh:runtime` refreshes the .claude/scripts mirror.

## Questions
None.
