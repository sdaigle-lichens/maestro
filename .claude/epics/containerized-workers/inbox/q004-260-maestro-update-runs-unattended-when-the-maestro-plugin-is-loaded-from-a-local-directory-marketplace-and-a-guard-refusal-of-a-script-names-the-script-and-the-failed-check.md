# Question q004: 260-maestro-update-runs-unattended-when-the-maestro-plugin-is-loaded-from-a-local-directory-marketplace-and-a-guard-refusal-of-a-script-names-the-script-and-the-failed-check.md

- Task: 260-maestro-update-runs-unattended-when-the-maestro-plugin-is-loaded-from-a-local-directory-marketplace-and-a-guard-refusal-of-a-script-names-the-script-and-the-failed-check.md
- Question file: /tmp/claude-501/q260-refresh.md
- Written: 2026-12-07T19:01:34.058Z
- From session: containerized-workers-260

Task 260: implementation, @test, @reviewer and @scribe are done in /Users/samueldaigle/Documents/gits/maestro-task-260 (uncommitted). The manager review was on-track and your hooks.md notes are written.

Needed on the host BEFORE the commit stop, relayed to the user: ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-260 refresh:runtime

Why: the worker container cannot write .claude/scripts, so two tests in apps/maestro/test/core/parity.test.ts (stale mirrors of .claude/scripts/lib/maestro-epic.cjs and .claude/scripts/maestro-approval-guard.cjs) fail until it runs. Full suite is otherwise green: 6163 of 6165, lint, check and typecheck clean.

Also for the user (acceptance criterion 4, their run, cannot be done in a container): after landing and merging 260 and refreshing the main checkout, update the plugin cache to 0.16.35, open a fresh ordinary session in a project that loads the maestro plugin from this repo as a local-directory marketplace, run /maestro-update, and record each step's result: sandbox-allow dry run, installer, render orchestrator, forked-agent review, stale-refs, workflow-drift.

Please relay the refresh command and tell me when it has run, and whether the user's run should be listed as pending in the done report.
