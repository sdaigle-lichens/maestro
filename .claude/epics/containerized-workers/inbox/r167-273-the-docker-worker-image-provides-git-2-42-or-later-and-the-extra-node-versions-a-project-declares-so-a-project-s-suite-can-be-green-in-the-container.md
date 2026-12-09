# Report r167: 273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.md

- Task: 273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.md
- Written: 2026-12-09T02:27:56.595Z
- From session: containerized-workers-273

Done report, task 273. Commit 48d353bf on task-273 (based on eb7fe6be). The full suite is green on it: just verify, 328 test files, 6262 tests passed, parity.test.ts 44 passed (after the host's refresh:runtime; the commit adds nothing after that run).

Outcome
- Git source checked, not assumed: bookworm ships 2.39.5; bookworm-backports has NO git package; trixie ships 2.47.3 and node:22-trixie-slim exists. BASE_IMAGE moved to node:22-trixie-slim (user accepted). Reasoning in .claude/maestro-tasks/notes/273-notes.md.
- worker_image.node: optional list of extra node majors (2-3 digit strings, "22" refused, null = absent). Each is copied from node:<major>-trixie-slim to /opt/node/<major>/ (node, npm, npx at /opt/node/<major>/bin/); PATH untouched, default node first. Malformed entry refused with the fix, in the reader and again in dockerfileFor; never reaches the Dockerfile.
- Image tag layout 10 includes node and the base; the stale-image message names each changed toolchain field (toolchain.node: +20 ...) instead of truncated JSON.
- The /maestro page card save keeps node (config.ts, types.ts, ipc.ts, maestro.tsx).
- Docs: maestro-architecture hooks.md, maestro-config-model skill, the orchestrator template's worker_image paragraph (rendered copy refreshed on the host). Plugin 0.16.44 (task 240 has 0.16.43).

Host checks still to run (no Docker here)
1. Build the image with worker_image.node ["20"]; in a container: git --version (2.42+), git worktree add --orphan, /opt/node/20/bin/node -v, default node first on PATH, python3, just --version, claude --version, cargo when rust is set.
2. playwright install --with-deps on Debian 13 for a project that pins an older playwright.

Findings
- NOT confirmed: why code-graph's tests need a second node; /home/superadmin/gits/code-graph is not mounted in this worker. The /opt/node/<major> layout is unchecked against them.
- Follow-up for code-graph: the missing graph.db in a fresh worktree is code-graph's to fix (its tests should create it); not done here.
- An extra major resolves to the newest release of that major at build time, so the tag does not change when upstream publishes a new one.

Post-mortem notes
- @test round 1 found 2 real defects (stale-image diff truncation, explicit null refused); fixed in one backend round. Its hand-off label matched no edge and needed a manager answer (q015); its round-2 run was cut off by a session restart, and the user confirmed the result.
- The reviewer's final message was only "HANDOFF: success", with no written findings.
- Scribe ended PARTIAL on a plugin template edit; routed through the manager (q017) to backend, costing a third host refresh.
- The plugin version needed re-numbering mid-task (240 took 0.16.43).
- The orchestrator saw "task file out of date in this container" on done; the manager ran done on the host (q019).

Suggested ticket changes: none.
