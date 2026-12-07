# Report r135: 262-each-project-lists-the-extra-tools-its-docker-worker-image-needs-in-its-own-maestro-json-and-a-check-that-needs-docker-is-handed-to-the-user-on-the-host.md

- Task: 262-each-project-lists-the-extra-tools-its-docker-worker-image-needs-in-its-own-maestro-json-and-a-check-that-needs-docker-is-handed-to-the-user-on-the-host.md
- Written: 2026-12-07T18:43:32.125Z
- From session: containerized-workers-262

Approval request: commit stop for task 262, HEAD 6cb24f42b29242c1ea12be723a8ae5eb4fd7c514 (uncommitted work in /Users/samueldaigle/Documents/gits/maestro-task-262, branch task-262).

Proposed commit message: feat(worker): per-project worker_image setting for the Docker worker image (task 262)
Body: optional worker_image { apt, rust } in .claude/maestro.json, validated by parseWorkerImage and part of the image tag inputs (no setting = unchanged image); settings-page card; template says a Docker step is handed to the user as a host command (socket never mounted); plugin 0.16.35; libs, mirrors and docs refreshed.

Verification: user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-262 refresh:runtime on the host; parity test 44 passed; just verify in the worktree exit 0 (315 files, 6117 passed, 14 expected fail, 6 skipped) on this tree. Reviewer: success, no blocking findings. Manager review m039 on-track.

Changed: 23 modified + 4 new test files (apps/maestro core/main/preload/renderer, plugins/maestro template/scripts/libs/plugin.json, .claude mirrors, maestro-architecture docs). Side effect of the rebuild: lib bundles maestro-epic and maestro-rule-move gained 6 lines each; maestro.json runtimeVersion 0.16.35.

Outstanding, NOT done (user's host run): image build proof (just --version 1.59.0; jq and cargo with a test worker_image setting) and changing the JUST_NPM_PACKAGE comment to verified with the date. Exact host commands will be sent with the done report; if the user wants this proven before the commit, say so.
