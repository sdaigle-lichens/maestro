# Question q005: 260-maestro-update-runs-unattended-when-the-maestro-plugin-is-loaded-from-a-local-directory-marketplace-and-a-guard-refusal-of-a-script-names-the-script-and-the-failed-check.md

- Task: 260-maestro-update-runs-unattended-when-the-maestro-plugin-is-loaded-from-a-local-directory-marketplace-and-a-guard-refusal-of-a-script-names-the-script-and-the-failed-check.md
- Question file: /tmp/claude-501/q260-refresh2.md
- Written: 2026-12-07T19:06:38.859Z
- From session: containerized-workers-260

Task 260: per your answer I bumped plugins/maestro/.claude-plugin/plugin.json to 0.16.36 in /Users/samueldaigle/Documents/gits/maestro-task-260 (uncommitted). .claude/maestro.json still records runtimeVersion 0.16.35, which only refresh:runtime updates.

Needed on the host once more, relayed to the user, BEFORE the commit stop: ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-260 refresh:runtime

Then I re-run the parity test and the full suite (last full run before the bump: 313 files, 6123 passed, exit 0) and send the commit request with the green result. Please tell me when it has run.
