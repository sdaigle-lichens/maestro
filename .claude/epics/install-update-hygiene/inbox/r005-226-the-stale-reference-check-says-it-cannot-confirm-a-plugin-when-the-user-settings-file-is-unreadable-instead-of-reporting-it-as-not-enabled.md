# Report r005: 226-the-stale-reference-check-says-it-cannot-confirm-a-plugin-when-the-user-settings-file-is-unreadable-instead-of-reporting-it-as-not-enabled.md

- Task: 226-the-stale-reference-check-says-it-cannot-confirm-a-plugin-when-the-user-settings-file-is-unreadable-instead-of-reporting-it-as-not-enabled.md
- Written: 2026-12-04T01:54:16.034Z
- From session: install-update-hygiene-226

Done: task 226, commit 927f53a on task-226.

Outcome: when a settings file exists but cannot be read (EACCES/EPERM, not missing, not unparseable), the stale-reference check no longer lists the plugin's skills as dangling. findStaleSkillRefs and maestro-stale-refs.cjs put them under unconfirmed with one unconfirmedNote line naming the file and reason; exit stays 0 and there is no count to change. Missing, readable-not-enabled and unparseable behave as before.

Verified: commit 927f53a, just verify exit 0 (lint, check, typecheck, test: 5018 passed, 14 expected fail, 6 skipped), parity test 44 passed. Reviewer passed it.

Extensions (per m003): the cannot-confirm case also covers the project settings.json and settings.local.json (layer precedence user < project < project local: a readable file naming the plugin outranks an unreadable one below it). whyUnavailable returns null for an unconfirmed plugin, so the pr-skill landing check is not blocked on a guess, and the seeder (firstAvailableSkill) uses a strict check so it never seeds an unconfirmed skill. Not affected: worker-runtime.ts and the maestro-update drift report. The app's dangling-skill view shares findStaleSkillRefs and stops showing the false entry, but does not show the unconfirmed note.

Plugin version: 0.16.7 to 0.16.8 on this branch. In a container I did not rebase or recompute the version; whoever merges second should rebase, rebuild (pnpm refresh:runtime) and take the next patch.

Post-mortem: the test agent was blocked by the approval guard (the orchestrator wrote the layer-precedence tests at the user's direction); the first test round found a real seeder defect (one backend loop-back); backend and reviewer ended without writing channel payloads (written by the orchestrator).

Gaps and suggestions: planPrLanding with an unreadable settings file has no test; the app's dangling view could show unconfirmedNote (new ticket); skillOverrides and disableBundledSkills in an unreadable file are still ignored.
