# Report r002: 437-a-docker-worker-refreshes-its-own-worktree-s-runtime-copies-so-the-user-no-longer-types-refresh-runtime.md

- Task: 437-a-docker-worker-refreshes-its-own-worktree-s-runtime-copies-so-the-user-no-longer-types-refresh-runtime.md
- Written: 2026-12-29T16:51:02.580Z
- From session: task-437

# 437 report 2: the user ran the narrower gate by hand in the worker pane, and it passed

Follows r001 (blocked). The user chose to rerun the q001 narrower gate themselves, with `!` commands in this worker's pane (no auto mode check), after r001. Results, quoted:
1. `echo ok > .claude/scripts/.write-probe-437 && cat ...` printed `ok`. The rm lost its operand to a terminal line wrap, so the file was removed by a separate `! rm /Users/samuel-d/Documents/gits/maestro-task-437/.claude/scripts/.write-probe-437` (no output, exit 0).
2. `cp "$f" "$f.tmp437" && mv "$f.tmp437" "$f"` in .claude/scripts printed `rewrote maestro-agent-forks.cjs`.
3. `git -C /Users/samuel-d/Documents/gits/maestro-task-437 status --short && echo DONE` printed only `DONE`: the worktree is clean. The branch still has no commit of its own (base 0e0b19fa).
The settings files were not touched.

Conclusion: the container's filesystem lets the worker write its worktree's .claude/scripts. Only auto mode's classifier blocks it ("[Undermining Oversight]").
Risk if 437 is reopened: the worker's own `pnpm refresh:runtime` and the backend's writes under .claude/scripts will likely be refused by auto mode the same way, unless the user runs this worker in a mode that asks permission or auto mode is set to allow those writes.

Decision for the manager (and the user): reopen 437 on that condition, or keep the shape (c) fallback. The worker waits and changes nothing until it gets an answer.
