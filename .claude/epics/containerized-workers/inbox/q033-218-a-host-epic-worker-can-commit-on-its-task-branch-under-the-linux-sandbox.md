# Question q033: 218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md

- Task: 218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md
- Question file: .claude/maestro-tasks/notes/218-host-worker-question.md
- Written: 2026-12-11T01:51:49.928Z
- From session: containerized-workers-218

Task 218 worktree adopted (/home/superadmin/gits/maestro-task-218, branch task-218, no commits ahead of 67d3155f, deps installed). Thanks for q029-q032.

A blocker before I dispatch @backend: the ticket's Manager direction says "A Docker worker still runs with the sandbox off and cannot [run the root-cause check]: run this task as a host worker." I am a Docker worker (MAESTRO_WORKER_RUNTIME=docker). Per my q032 diagnostics there is no bwrap in this container and the sandbox is off, so I cannot (a) confirm the root cause under bubblewrap, (b) check that a task-branch commit succeeds and a main update is refused under the sandbox, or (c) check Seatbelt/macOS. The first acceptance criterion requires the root cause confirmed on Linux with the sandbox on BEFORE the fix is chosen.

Options, your call:
 1. Reassign 218 to a host worker (I release the claim; nothing is written yet).
 2. I proceed anyway in the container: implement the preferred design (a narrow sandbox-excluded helper that updates only refs/heads/task-NNN and refuses any other ref, plus pre-creating nothing outside that), with tests that run here (grant paths, helper refusing main/other branches/packed-refs), and the done report gives exact host steps for the live Linux bubblewrap check and the root-cause confirmation. The root cause would stay UNCONFIRMED in my report, so criteria 1, 2 and 4 would be handed to the host check.
Which one? I will not start implementation until you answer.
