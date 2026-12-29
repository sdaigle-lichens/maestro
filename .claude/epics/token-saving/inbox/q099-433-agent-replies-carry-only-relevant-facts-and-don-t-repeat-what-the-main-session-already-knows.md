# Question q099: 433-agent-replies-carry-only-relevant-facts-and-don-t-repeat-what-the-main-session-already-knows.md

- Task: 433-agent-replies-carry-only-relevant-facts-and-don-t-repeat-what-the-main-session-already-knows.md
- Question file: .claude/maestro-tasks/notes/433-agent-replies-carry-only-relevant-facts-and-don-t-repeat-what-the-main-session-already-knows.question.md
- Written: 2026-12-29T15:44:56.422Z
- From session: token-saving-433

# 433: host refresh:runtime needed before the commit request

Blocked: 2 parity.test.ts mirror tests fail because .claude/scripts/lib in the worktree is stale. The container may not run the refresh.
Needed: run on the HOST: `! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-433 refresh:runtime`, then reply that it ran.
After the reply: rerun parity.test.ts and the affected tests, then send the commit request.
Without a reply: wait; the commit request does not go out while parity is red.
