# Direction brief — task 369, round 1

## Goal
Add a --claude-launcher opt-in to plugins/maestro/scripts/maestro-sandbox-allow.cjs so a host worker's sandbox can read the claude launcher under $HOME, letting `maestro-epic.cjs ready` answer the worker image check; maestro-update offers it only for Docker-worker projects.

## Deviations
- The builder wrote no tests (its role rules leave them to @test); every acceptance case is listed in the test hints for the @test step that comes next.
- No .claude/scripts mirror exists for this script and no generated lib changed, so no refresh:runtime is needed (parity test passes).
- The launcher's symlink target (version folder) gets no entry. The dry run reports claudeLauncher.target / targetReadable instead of assuming; host layout verified only via the ticket's own host check.

## Decisions
- Entry is the link path PATH resolves to (e.g. ~/.local/bin/claude), absolute; a hand-written ~ form counts as present.
- Plain --apply never adds it; plain --remove takes it out; --remove --claude-launcher only it.
- Decline record claude-launcher-decline.json beside herdr-decline.json; --ask-claude-launcher re-asks; an apply with the opt-in clears it.
- Dry-run claudeLauncher.ask: sandbox on, launcher under home, entry missing, no matching decline; null when hidden user settings could decide sandbox state. The worker_runtime docker gate lives in the skill, not the script.
- Inside the sandbox, a home PATH folder that can't be read is reported as hidden: true.

## Touches
- plugins/maestro/scripts/maestro-sandbox-allow.cjs
- plugins/maestro/skills/maestro-update/SKILL.md (one passage)
- plugins/maestro/skills/maestro-install/references/sandbox.md (lists the opt-ins, so a section was added)
- plugins/maestro/.claude-plugin/plugin.json 0.16.128 → 0.16.129

## Sibling impact
Parallel with 364-368 per the ticket; whichever merges second re-bumps plugin.json.

## Questions
None. The host acceptance check (`ready <slug>` after `--apply --claude-launcher`) will be requested from the host before landing.

## Verified
Uncommitted working tree on task-369 (base 7b9e700b). The builder ran the affected vitest files (sandbox-allow-script, sandbox-allow-user-settings-309, help-surface, runtime-version-and-payload, user-settings-hidden-309, parity), plus just check and lint-file/format-file on the script: all pass. Full verification left to the landing.
