# Report r210: 283-a-docker-worker-shows-the-same-status-line-as-the-user-s-host-sessions.md

- Task: 283-a-docker-worker-shows-the-same-status-line-as-the-user-s-host-sessions.md
- Written: 2026-12-15T12:18:42.188Z
- From session: containerized-workers-283

# Done report: 283, a Docker worker shows the host user's status line

## Outcome

Done and committed on `task-283`, not merged. Ready for its merge turn.

- Commit: 8e72be0b0dd7 (22 files, on top of e1941927), approved by the user (record for r209).
- Run on the same files just before the commit: type check passes; worker, parity and isolation tests 1146 passed, 6 skipped, 0 failed (55 files). The mirrors were refreshed by the user.
- full verification left to the landing

## What changed

- At each launch and resume the launcher carries the host user's `statusLine` object, unchanged, in the launch-time settings, unless the main checkout's `.claude/settings.json` or `.claude/settings.local.json` has that key.
- If one of those project files cannot be read, none is carried and one line says so.
- One launcher line names any path under the host home in the command as unavailable in the container.
- jq is in the base image packages; image layout 11 to 12. Plugin 0.16.83.
- Docs: maestro-architecture, workers-and-landing, plugin-libs-parity and task-queue's epics.md.

## Findings

- The status line command is part of the `docker run` arguments, so it is visible in the host's process list: a secret must not be typed into it. The maestro-architecture docs say so.
- A malformed or unreadable `~/.claude/settings.json` gives no status line and no notice. `CLAUDE_CONFIG_DIR` is not read.
- Overlap with 213: whichever lands second brings in main, rebuilds the libs and bumps above main's version.

## Live check owed by the user, after the merge

1. Rebuild the worker image once (the tag changed): `node .claude/scripts/maestro-worker-runtime.cjs image`
2. Launch a new Docker worker and check that its herdr pane shows the same status line as a host session.

## Post-mortem

None recorded.

## Suggested ticket changes

None.
