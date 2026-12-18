# Report r033: 344-maestro-update-runs-end-to-end-in-a-sandboxed-session-with-at-most-one-command-the-user-types.md

- Task: 344-maestro-update-runs-end-to-end-in-a-sandboxed-session-with-at-most-one-command-the-user-types.md
- Written: 2026-12-18T12:16:57.144Z
- From session: install-update-hygiene-344

Task 344 done: maestro-update runs end to end in a sandboxed session with at most one ! line.

Outcome: all six findings fixed. Step 1 stops for the single allow-list apply, re-checks, then runs installer/renderer/fork update in session; new pinned excluded command report-reconcile (protected floor 0.16.117, user-accepted via m012); report-reconcile prints one JSON line with the exact ! command on an unopenable store, list is a short summary (show / --full for full texts), apply --manifest applies every approved merge; apply refuses symlinked/hard-linked write targets and inputs outside the project; scripts given an absolute project no longer read the cwd. Plugin 0.16.116 -> 0.16.117.

Commit: a4eb6bc17b1424e3935df300231bd554f0c5201e on task-344 (base 0c03187f).
Run on it: type check pass; test/core/parity.test.ts + report-reconcile-344, report-reconcile, report-seeds-reconcile-340, protected-copy-floor-319, sandbox-allow-script, approval-guard-257: 7 files, 215 passed (after the host's refresh:runtime). Full verification left to the landing.

Findings:
- .claude/settings.json left unstaged per q002: the host refresh re-added project-local hooks (fallback because the installed plugin 0.16.116 is below the new floor). The user restores it with: ! git -C /Users/samueldaigle/Documents/gits/maestro-task-344 restore .claude/settings.json
- This repo must update its installed plugin to 0.16.117 (/plugin, then /reload-plugins) before the next refresh:runtime, or the same local-hook fallback comes back.
- Version rule for the merge turn: every change under plugins/maestro/ bumps plugins/maestro/.claude-plugin/plugin.json (patch); re-check against the default branch's version at merge.
- Branch touches host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json): merge needs the user's recorded answer (host-run-change).

Post-mortem: p018 (new excluded helper shipped without write-target link checks; reviewer FAIL, one extra round), p019 (re-review edge vs plan loop-back reset disagree).

Suggested follow-ups: maestro-architecture skill should note applyExcludedRun no longer depends on process.cwd() and the deleted-cwd rule (scribe left it unverified).
