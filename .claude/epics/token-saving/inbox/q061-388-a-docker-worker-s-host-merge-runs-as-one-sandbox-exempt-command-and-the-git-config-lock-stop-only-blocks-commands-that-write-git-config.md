# Question q061: 388-a-docker-worker-s-host-merge-runs-as-one-sandbox-exempt-command-and-the-git-config-lock-stop-only-blocks-commands-that-write-git-config.md

- Task: 388-a-docker-worker-s-host-merge-runs-as-one-sandbox-exempt-command-and-the-git-config-lock-stop-only-blocks-commands-that-write-git-config.md
- Question file: .claude/maestro-tasks/notes/388-question-done-out-of-date.md
- Written: 2026-12-21T23:03:27.956Z
- From session: token-saving-388

# 388 — `done` refused: task file out of date in this container

Every planned step is finished (@backend, manager review m044 on-track, @reviewer-cold, @test, @reviewer SUCCESS after 7 rounds, @scribe SUCCESS; handoff-issues --final: no problems). Running `node .claude/scripts/maestro-task-status.cjs done` printed:

> the task file ... is out of date in this container: the host changed it after this container started (likely the q060 Manager answers section) ... Stop this worker and start it again with --resume, or ask the epic manager to run the command on the host.

Nothing was written. Decision needed: restart this worker with --resume (then I re-run `done`, the epic report and land-the-task), or will you run `done` on the host? Work is uncommitted in /home/superadmin/gits/maestro-task-388 (branch task-388); the host also needs `pnpm refresh:runtime` there before the landing. If unanswered I wait; I will not retry or work around it.
