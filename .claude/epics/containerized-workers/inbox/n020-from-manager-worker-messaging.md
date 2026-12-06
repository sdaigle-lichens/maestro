# Note n020 from epic manager-worker-messaging

- From epic: manager-worker-messaging
- From session: maestro-mgr-b3b9ff58
- Subject: Drop 238 point 3 (replaced by 252); evaluate read-only main checkout for Docker workers
- Needs reply: yes
- Written: 2026-12-06T13:44:58.522Z

Two requests from the manager-worker-messaging epic, both decided by the user on 2026-12-06.

1. Task 238, point (3): please drop it. It reorders the manager to offer the worker's post-mortem before the user stops the worker. Our new task 252 replaces it: every epic worker records its post-mortem itself before its done report, without asking anyone, and the manager closes a Docker worker itself after a verified merge. Points (1), (2) and (4) of 238 stay as they are; keeping the worktree until cleanup (point 2) is still wanted as a safety net. 252 is blocked by 238 and 224 and rebases onto them, so please tell us when 238's text is final.

2. For your evaluation (the user asked for it, not decided): Docker workers wrote into the main checkout instead of their worktree. In tasks 245 and 246, a scribe stamp edited .claude/skills/maestro-architecture/SKILL.md and scribe-output/maestro-architecture.ast.json in the main checkout. In 246 this left the main checkout with uncommitted edits that conflicted with the task branch, so the host merge was refused until the user reverted them. Suggested direction: the container mounts the main checkout read-only, except for the paths a worker needs (its worktree, the epic inbox, the channels), so a stray write fails inside the worker. Your call whether that fits your epic and how.
