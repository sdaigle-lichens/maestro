# Report r136: 262-each-project-lists-the-extra-tools-its-docker-worker-image-needs-in-its-own-maestro-json-and-a-check-that-needs-docker-is-handed-to-the-user-on-the-host.md

- Task: 262-each-project-lists-the-extra-tools-its-docker-worker-image-needs-in-its-own-maestro-json-and-a-check-that-needs-docker-is-handed-to-the-user-on-the-host.md
- Written: 2026-12-07T18:44:20.221Z
- From session: containerized-workers-262

Done report: task 262, commit 40ab9e4f8251154ac0d5960453a7501945a88039 on task-262.

Outcome: worker_image { apt, rust } in .claude/maestro.json for a project's Docker worker image (validated by parseWorkerImage, three checks before any Dockerfile text; part of the image tag inputs so a change reports a rebuild; no setting = unchanged image/tag). Settings-page card on /maestro. Docker socket never mounted; the orchestrator template says a Docker step is handed to the user as an exact host command. Plugin 0.16.35, libs/mirrors/rendered orchestrator refreshed (user ran pnpm --dir <worktree> refresh:runtime), maestro-architecture docs updated.

Verification: on this tree (same content as committed): parity test 44 passed; just verify in the worktree exit 0 (315 files, 6117 passed, 14 expected fail, 6 skipped). The rebase onto the host default branch was skipped (container); the host merge integrates newer commits and the plugin version may need the next patch if another plugin task merged first.

NOT DONE (user's host run, acceptance criterion 5 still open): the live image proof and flipping the JUST_NPM_PACKAGE comment from pending to verified with the date. Host commands, from a project with a justfile and a test setting "worker_image": {"apt": ["jq"], "rust": "1.80.0"} in its .claude/maestro.json:
  ! node .claude/scripts/maestro-worker-runtime.cjs image
  ! docker run --rm --entrypoint sh $(node .claude/scripts/maestro-worker-runtime.cjs image --print-tag) -c 'just --version; jq --version; cargo --version'
Expect "just 1.59.0", jq and cargo versions. Paste the output; the done report will record it as the user's run and the comment change follows.

Findings: reviewer warnings only (rustup via curl | sh; rust adds curl gcc libc6-dev). Post-mortem: none. Pipeline notes: backend and reviewer ended without writing channel payloads; the orchestrator wrote them from their final messages.
