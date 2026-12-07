# Report r141: 260-maestro-update-runs-unattended-when-the-maestro-plugin-is-loaded-from-a-local-directory-marketplace-and-a-guard-refusal-of-a-script-names-the-script-and-the-failed-check.md

- Task: 260-maestro-update-runs-unattended-when-the-maestro-plugin-is-loaded-from-a-local-directory-marketplace-and-a-guard-refusal-of-a-script-names-the-script-and-the-failed-check.md
- Written: 2026-12-07T19:11:08.584Z
- From session: containerized-workers-260

Done report for task 260. Commit e3be0095 on task-260 (committed under the recorded commit approval for 6cb24f42).

Verified on the pre-commit tree: parity test passes after the user's host refresh (44 passed); just verify exits 0, 313 files, 6123 passed, 14 expected fail, 6 skipped, lint/check/typecheck clean. Turbo replayed the full test run from before the 0.16.36 bump (plugin.json is not a turbo input); parity ran fresh after it. The suite has NOT been run on a merge with main.

Outcome: the approval guard trusts a shipped plugin script run from a local-directory marketplace source folder only when it is byte-identical to the installed cache copy (file and lib folder, no symlink out); a script refusal now names the script file and the failed check. Plugin 0.16.36. Your two notes (record is only a hint, accepted writable-folder limit) are in the hooks sub-concept.
Findings: of the maestro-update steps only the sandbox-allow script and the installer hit the refusal; render, forked-agent review, stale-refs and workflow-drift already pass.
Post-mortem: none, except the backend ended HANDOFF: success with no channel payload; resumed it and wrote the file myself.

Acceptance criterion 4 (unattended /maestro-update in a fresh host session): PENDING, the user's run after the merge, with the plugin cache at the merged version. Steps: update the plugin cache, open a fresh ordinary session in a project loading the maestro plugin from this repo as a local-directory marketplace, run /maestro-update, record each step's result and any refusal text: sandbox-allow dry run, installer (maestro-install.js), render orchestrator, forked-agent review (maestro-agent-forks.cjs), maestro-stale-refs.cjs, maestro-workflow-drift.cjs.

BLOCKED: your direction to merge main (7756345f, 262) into task-260 is denied by the Maestro landing gate: git merge in the worktree needs a "merge" approval record, which does not exist, so nothing was merged and the worktree is clean at e3be0095. Options: (a) record the merge approval so I can merge main in here, then I rebuild the libs or mirrors and ask for the host refresh; (b) skip it: the host merge integrates main, and the version then needs 0.16.36 kept and the libs and mirrors rebuilt on the host. Tell me which.
