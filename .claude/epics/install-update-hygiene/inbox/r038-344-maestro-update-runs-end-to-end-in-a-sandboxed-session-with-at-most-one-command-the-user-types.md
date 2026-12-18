# Report r038: 344-maestro-update-runs-end-to-end-in-a-sandboxed-session-with-at-most-one-command-the-user-types.md

- Task: 344-maestro-update-runs-end-to-end-in-a-sandboxed-session-with-at-most-one-command-the-user-types.md
- Written: 2026-12-18T12:35:46.056Z
- From session: install-update-hygiene-344

Refresh request (344, merge turn 2): run on the host, exactly

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-344 refresh:runtime

State: merged 45e74ebf with no conflict (merge commit ddab3297cedaa08016c29065aa31e912fb676a21). Both branches had 0.16.117, so per your direction I set this change to 0.16.118, uncommitted for now:
- plugins/maestro/.claude-plugin/plugin.json 0.16.118, .claude/maestro.json runtimeVersion 0.16.118
- PINNED_COMMANDS_MIN_VERSION (protected-plugin.ts) 0.16.117 -> 0.16.118: main's 0.16.117 is 342's release and has no report-reconcile, so the floor must name the first version that does. Its test and the installing-maestro / updating-maestro skill lines updated to match.
- libs rebuilt with just plugin-libs (maestro-epic.cjs, maestro-skill-availability.cjs).

Affected tests: 192 of 194 passed; the only 2 failures are parity.test.ts naming .claude/scripts/lib/maestro-epic.cjs and maestro-skill-availability.cjs as stale, which the refresh fixes. Full verification left to the landing (tested run after the refresh).
If the refresh changes .claude/settings.json again, I will not stage it.
After the refresh I will re-run parity and the affected tests, then ask for a commit approval for the version commit, then run tested --base 45e74ebf.
