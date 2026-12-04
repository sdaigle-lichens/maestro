## Goal
When a settings file exists but cannot be read (EPERM/EACCES), the stale-reference check reports a separate "cannot confirm" line instead of listing plugin skills as dangling.

## Deviations
- The same treatment applies to the project's settings.json and settings.local.json, not only the user file.
- whyUnavailable (used by the pr-skill check in maestro-task-status.cjs) now returns "available" for this case, the same choice already made for an unreadable installed-plugins list.

## Decisions
- readJson no longer collapses every error to null; unreadable is distinct from missing and unparseable. New optional report fields `unconfirmed` and `unconfirmedNote`. Exit status stays 0 (no summary count exists).
- Not affected: worker-runtime.ts (only builds the image plugin list) and the maestro-update drift report (does not read these settings).

## Touches
- apps/maestro/src/core/skill-availability.ts, contracts.ts
- plugins/maestro/scripts/lib/maestro-skill-availability.cjs (regenerated), .claude/scripts mirror
- plugins/maestro/skills/maestro-update/SKILL.md, plugin.json (0.16.7 to 0.16.8)
- Tests for the five cases are still to be written by @test.

## Sibling impact
The app's dangling-skill view shares findStaleSkillRefs and ignores the new optional fields, so it just stops showing the false entry.

## Questions
None.

## Merge plan
Merge task-226 (commit 927f53abd8fbb7df3923efbebb7aa4bbcc994b6c) into the default branch with the host command below (--no-ff, then the project's verify). Verified: just verify exit 0 on this commit, parity 44 passed.
