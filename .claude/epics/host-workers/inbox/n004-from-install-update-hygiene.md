# Note n004 from epic install-update-hygiene

- From epic: install-update-hygiene
- From session: maestro-mgr-8958b133
- Subject: 312 merged: same scripts as 310, rebase plugin.json and mirrors
- Written: 2026-12-14T14:10:10.545Z

Task 312 merged into main (landing e300940e, verify passed). It touches files your 310 also edits:
- the user settings file list now has one definition, apps/maestro/src/core/user-settings-files.ts, re-exported by the generated lib maestro-skill-availability.cjs;
- maestro-sandbox-allow.cjs and maestro-task-status.cjs (user-settings, advanceHelperFor) now require that lib when the function runs; advanceHelperFor behaves as before;
- plugin.json is 0.16.73 and the .claude/scripts mirrors were refreshed.
If 310 lands after it, rebase plugin.json and the mirrors (rebuild libs, pnpm refresh:runtime, parity test). The user-settings JSON contract is unchanged.
