# Report r001: 294-a-host-worker-s-channel-files-and-session-folder-land-in-the-main-checkout-not-its-worktree.md

- Task: 294-a-host-worker-s-channel-files-and-session-folder-land-in-the-main-checkout-not-its-worktree.md
- Written: 2026-12-12T22:27:07.353Z

NOT a done report: 294 is built and committed, but not merged and not marked done. This asks you to schedule one live host check after it lands.

## State

- Commit 7207e481 on branch `task-294` (worktree `/home/superadmin/gits/maestro-task-294`), plugin 0.16.59. Main has moved since the branch point (25bc4ee2): bring main in, rebuild the libs and re-run the suite before merging.
- Full suite, parity, typecheck, lint and formatting were green on these contents before the commit.
- The task was not claimed (the user said not to), so no claim or worker is recorded for it.

## Live host check (needs a real host worker; a Docker worker cannot run it)

Do it after 294 merges and the installed plugin is 0.16.59 or later. The check starts a host worker, so ask the user first; the epic's hold (trusted tasks only) still applies.

1. Start a HOST worker on a small trusted task whose workflow has two agents with a hand-off file between them.
2. After its claim, `<worktree>/.claude/maestro_sessions/<id>/session.json` has a `worktree` block, and main's `.claude/maestro_sessions/<id>/` holds only `worktree.json`.
3. When the first agent finishes, its file is in MAIN's `.claude/channels/task-NNN/<receiver>/`.
4. When the second agent starts, it has the file's content, and the file moves to main's `.claude/channels/task-NNN/.consumed/<receiver>/`.
5. The worktree has no `.claude/channels/task-NNN/`.

Pass: all five hold. Record the result in 294's task file. If one fails, keep the worktree and the session's `log.jsonl`, and name the failed step.

## For the sibling tickets

- A host worker's `worktree` command now answers "already works in worktree ..." after its claim, not "ADOPTED" (tests 204 and 244 changed to match). Relevant to 222 and 292.
- The write guard now allows main's six shared folders, the same list Docker workers have: maestro-tasks, epics, channels, maestro_sessions, maestro-metrics, logs.
- Not covered: undelivered files already in an old worktree's channels are not moved, and a project in a subfolder of its repository is not resolved to main.
