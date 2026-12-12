# Report r198: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md

- Task: 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md
- Written: 2026-12-12T13:49:45.128Z
- From session: containerized-workers-288

Approval request: stop "commit", task 288-a-docker-worker-s-merge-trusts-the-tests-it-ran-in-its-container-and-runs-no-project-command-on-the-host-with-test-failures-going-to-the-manager-first.md, commit d7519726dacb091bb02dd7458bb7e9d9a5cd5df9 (the HEAD the approval-check names; the work is uncommitted on task-288 in /home/superadmin/gits/maestro-task-288).

Proposed commit message:
  feat(landing): a Docker worker's merge runs only git on the host and trusts the worker's test record (task 288)
  (body: merge-turn, tested record, launch-record runtime source, host-run-file gate, failure rules and per-task attempt count; plugin 0.16.54)
  Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

Files to commit (all of git status in the worktree): apps/maestro/src/core/{merge-trust(new),epics,landing-plan,manager-approval}.ts, plugin-entries/maestro-epic.ts; tests merge-trust-288 (new), landing-212, merge-host-refusal-238, worker-registration-281; plugins/maestro scripts maestro-task-status/maestro-epic/maestro-worker-runtime (+ regenerated lib/*), skills land-the-task and maestro-manager, templates/maestro/SKILL.md, plugin.json (0.16.54); their .claude/scripts mirrors, .claude/skills/maestro/SKILL.md, .claude/maestro.json (from the user's refresh:runtime); .claude/skills/{task-queue,maestro-architecture} and scribe-output ast json; notes/212-container-rebase-check.md.

Verification (Manager direction point 5):
- Full run: the one that passed at 01:27:56Z on 2026-12-12 (just verify green on the tree after the first refresh). No full run since, per the user.
- Files changed after that run: plugins/maestro/scripts/maestro-task-status.cjs (--no-renames on both trust diffs; mergeRuntimeFor comment) and its .claude/scripts mirror, apps/maestro/src/core/merge-trust.ts (header comment), plugins/maestro/scripts/lib/*.cjs (regenerated) and mirrors, apps/maestro/test/core/merge-trust-288.test.ts (2 new rename tests), .claude/skills/{task-queue,maestro-architecture}/SKILL.md, task-queue/sub-concepts/landing.md and scribe-output ast files (docs), .claude/skills/maestro/SKILL.md.
- Targeted tests after it: 7 files, 177 tests green (merge-trust-288 49/49, merge-host-refusal-238, worker-registration-281, landing-212, containerized-commands-191, container-task-status-189, manager-approval-177); tsc --noEmit clean; eslint on touched files clean apart from one pre-existing warning; parity test 44/44 after the user's second host refresh:runtime. Not run: Docker.
- Reviewer: FAIL round 1 (rename detection hid paths) fixed; re-review SUCCESS.

Not covered by this request, and next: manager direction point 4. 0aa43e79 is readable by SHA in the container and merges cleanly into this HEAD in a read-only merge-tree; taking it into the branch is a merge commit that needs its own approval once this commit exists. I will send that as a second request and report the result.

Review files: .claude/maestro-tasks/288-...review.md and .review-2.md.
