# The stale-reference check says it cannot confirm a plugin when the user settings file is unreadable, instead of reporting it as not enabled

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Reported by another session's manager (walking-skeleton-manager, project acces-portail-email, 2026-12-03), passed on at the user's request. The stale-reference check (maestro-stale-refs.cjs) reports the skill react-stack:react-stack as a plugin that is not enabled, although that skill is loaded in the session, so the plugin is probably enabled in the user's own ~/.claude/settings.json. The sandbox blocks reading that file (maestro-sandbox-allow.cjs reports EPERM on it, under unparseableSettings). Assumed, unverified: that the check treats an unreadable user settings file as 'no plugins enabled' and so prints a dangling reference that is not one. Confirm that cause first (read the script and reproduce with an unreadable user settings file), and check whether the same read is used by any other command that decides 'plugin not enabled' (the Maestro app's dangling-skill view from task 091 and the maestro-update drift report are candidates). Build: when the user settings file cannot be read (permission error, not just missing, and not just unparseable), the check does not report the plugin's skills as dangling; it reports them as 'cannot confirm, user settings unreadable' with the reason, in its own line apart from the real dangling references, and its exit status and any summary count do not treat them as errors. A file that is missing or readable and does not enable the plugin still reports as before, and a file that is unparseable keeps whatever message it has today. Including messages in source code and the script's printed output; update the maestro-update skill text where it describes the check and its output, tests for each case (readable and enabled, readable and not enabled, missing, unreadable, unparseable), the plugin version bump (patch), regenerated libs and .claude/scripts mirrors if the script or its lib changes.

## Acceptance criteria

- [ ] With an unreadable user settings file, the stale-reference check does not list the plugin's skills as dangling; it prints a separate 'cannot confirm' line that names the unreadable file and the reason
- [ ] A readable file that does not enable the plugin, a missing file and an unparseable file behave as they do today, and a test covers each of the five cases
- [ ] Any other command that decides 'plugin not enabled' from the same read is checked and fixed the same way, or the done report says it is not affected
- [ ] The maestro-update skill describes the new line; the full suite is green; plugin version bumped (patch), libs regenerated, parity passes

## Touched surfaces

- plugins/maestro/scripts/maestro-stale-refs.cjs (hand-written, to be confirmed) and any lib it uses in apps/maestro/src/core/plugin-entries; generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- plugins/maestro/skills/maestro-update/SKILL.md
- plugins/maestro/.claude-plugin/plugin.json (version)
- tests under apps/maestro/test
- overlaps the other task written with it and containerized-workers tasks 218, 221, 222 and 223 on the plugin version and generated libs: parallel OK, whoever merges second rebases, rebuilds and takes the next patch version

## Blocked by

None — can start immediately

## Post-Mortem

- **Problem:** The test agent was blocked by the Maestro approval guard (PreToolUse on REPL), which rejected every script that inserted the layer-precedence tests; the orchestrator wrote them after the user said so.
  **Fix:** none
- **Problem:** The first test round found a real defect (seedSkillsFor treated an unconfirmed plugin as available), so the work looped back to the backend once.
  **Fix:** none
- **Problem:** The backend and reviewer ended HANDOFF: success without writing their channel payloads; the orchestrator wrote them from the returned JSON.
  **Fix:** none
