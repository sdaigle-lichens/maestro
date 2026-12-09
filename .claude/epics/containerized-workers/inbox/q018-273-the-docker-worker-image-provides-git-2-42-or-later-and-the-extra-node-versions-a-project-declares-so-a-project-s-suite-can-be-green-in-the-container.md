# Question q018: 273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.md

- Task: 273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.md
- Question file: /tmp/claude-1000/q273e.md
- Written: 2026-12-09T02:04:04.029Z
- From session: containerized-workers-273

Task 273: @backend made the one template edit (plugins/maestro/templates/maestro/SKILL.md, worker_image paragraph now names node and /opt/node/<major>/bin/node). The rendered .claude/skills/maestro/SKILL.md is stale, so two tests fail (PRINCIPLES parity in parity.test.ts, tampered-STEPS in refresh-runtime-script.test.ts) until the host runs:
! pnpm --dir /home/superadmin/gits/maestro-task-273 refresh:runtime
I will then re-run parity and the full suite and go on to the commit stop.
