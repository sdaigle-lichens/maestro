# Report r002: 432-maestro-install-and-update-can-add-the-secret-scan-to-any-project-s-commits.md

- Task: 432-maestro-install-and-update-can-add-the-secret-scan-to-any-project-s-commits.md
- Written: 2026-12-29T14:00:39.166Z
- From session: task-432

Outcome: done
Task: 432-maestro-install-and-update-can-add-the-secret-scan-to-any-project-s-commits.md
Commit: dfea63da5ab33ba06a474906cf6851e8ac2f0680 on task-432 (parent 9f7e50cc), 49 files. Commit approved by the user's recorded answer (r001).
Verified on the tree committed: vitest, 12 affected files (parity, 432/424 secret-scan, plugin-version-424, uninstall, uninstall-plugin-script, renderer secret-scan-432-ui): 204 passed, 0 failed, after the host refresh:runtime. Earlier on the same code: just typecheck, just check, just lint ok. Full verification left to the landing (the tested run in the merge turn).
Reviews: manager m001 on-track; cold review SUCCESS (twice); @reviewer FAIL in round 2 (the app's uninstall messaging and install lines), fixed, then SUCCESS; @scribe docs done.
Version: plugin.json 0.16.182; main is at 0.16.181 (429), so it is still ahead. The merge turn applies the rule (patch bump above main's) and rebuilds the libs and mirrors if needed.
Host-run files in the diff: .claude/maestro.json (runtimeVersion stamp), .claude/agent-forks.json (fork version stamp), .claude/scripts mirrors, .claude/skills and .claude/rules docs: merge needs the user's recorded answer (host-run-change).
Untested or open:
- the uninstall/purge dialogs and the removal card were not run in a window; pinned at source level only
- the versioned-source skip branch, the first scan's "could not run" wording, the verify CI failure on a missing base
- if the uninstall plan fetch fails, plain Uninstall runs without the preview, with no error shown
- protected-plugin.ts changed: the landing needs the sandbox-skipped test line from the user
- a foreign pre-commit: Step 0 still suggests just install-git-hooks until the scan copy exists; the verify notice wording could be clearer (reviewer: not a blocker)
- 19 unhandled skill-gap reports wait for a scribe (gap-reports)
Post-mortem: p002 (high, incomplete app surface), p003 (handoff label format), p004 (test coverage gap), p005 (low, renderer work and no UI check), p006 (stale runtime mirrors).
After the merge, the user: updates the plugin, /reload-plugins, then runs the Maestro update here once so this repo's old hook is replaced by the shared one (secret_scan is unset here, so it asks).
