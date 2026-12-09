# Report r166: 273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.md

- Task: 273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.md
- Written: 2026-12-09T02:20:27.137Z
- From session: containerized-workers-273

Approval request: stop "commit", task 273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.md, commit eb7fe6be9b19f82455144531bfcefb552296952b (the task branch HEAD before the commit; the work is uncommitted in /home/superadmin/gits/maestro-task-273).

Verified on this tree: just verify green (328 test files, 6262 tests), parity.test.ts 44 passed, after the host's refresh:runtime. Plugin version 0.16.44. Review file: /home/superadmin/gits/maestro/.claude/maestro-tasks/273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.review.md (round 1 direction brief).

Proposed commit (one commit, all task files incl. generated libs, mirrors, rendered orchestrator, scribe-output ast, notes, tests):
feat(workers): the Docker image has git 2.42+ and extra node versions (task 273)

Base image moves to node:22-trixie-slim (bookworm-backports has no git; trixie ships 2.47.3). New optional worker_image.node: extra node majors copied to /opt/node/<major>/, default node stays first on PATH. Malformed entries are refused with the fix; node and the base join the image tag, and the stale-image message names each changed toolchain field. Plugin 0.16.44.

Host checks still open (to go in the done report): the real image build, and playwright/Debian 13 check. Follow-up for code-graph: missing graph.db in a fresh worktree.
