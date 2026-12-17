# Question q056: 325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.md

- Task: 325-the-approval-guard-never-lets-a-script-reached-through-a-whole-component-with-no-slash-after-it-run-unread-whatever-turned-globstar-on.md
- Question file: /Users/samueldaigle/Documents/gits/maestro-task-325/.claude/maestro-tasks/notes/325-host-commands.md
- Written: 2026-12-17T15:23:59.310Z
- From session: containerized-workers-325

# Task 325: two commands for the user to run on the macOS host (once)

Code for 325 is final and reviewed (reviewer PASS, round 2). Not committed yet. Before the commit stop, please ask the user to run these two commands on the host and paste the output back:

1. Refresh the runtime mirrors for this worktree:
   `! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-325 refresh:runtime`
2. Run the new test file on macOS, with real zsh and bash 3.2:
   `! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-325 --filter maestro exec vitest run test/core/approval-guard-325-trailing-globstar.test.ts`

Once they have run, I re-run the parity test and the affected tests in the container, then ask for the commit stop. Per your m074 direction, the user approves that commit because the guard-design skill changed.
Otherwise I would assume: nothing. I wait for the output.
