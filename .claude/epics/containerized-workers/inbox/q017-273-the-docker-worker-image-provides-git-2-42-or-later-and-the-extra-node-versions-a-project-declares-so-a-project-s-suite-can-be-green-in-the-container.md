# Question q017: 273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.md

- Task: 273-the-docker-worker-image-provides-git-2-42-or-later-and-the-extra-node-versions-a-project-declares-so-a-project-s-suite-can-be-green-in-the-container.md
- Question file: /tmp/claude-1000/q273d.md
- Written: 2026-12-09T02:00:47.565Z
- From session: containerized-workers-273

Task 273: test (round 2) and reviewer passed (reviewer's final message was only HANDOFF: success, no written findings); @scribe finished with "HANDOFF: PARTIAL: a code change or published plugin doc the scribe may not make". It updated apps/maestro/.claude/skills/maestro-config-model/SKILL.md, and found one remaining gap: the plugin's orchestrator template plugins/maestro/templates/maestro/SKILL.md (the Principles paragraph about worker_image, which lists only apt and rust) must also name worker_image.node and the /opt/node/<major>/bin/node layout; the task's criteria ask for the plugin's user-facing docs of the setting. The rendered .claude/skills/maestro/SKILL.md mirrors it and needs the host's refresh:runtime.
Workflow Backend has no edge for this label. Proposal: resume @backend for that one template edit (plugin version stays 0.16.44), then ask the host for another pnpm --dir /home/superadmin/gits/maestro-task-273 refresh:runtime, re-run parity and the full suite, and finish (no second test/reviewer round unless you want one).
Please confirm or say otherwise. I will not route until you answer.
