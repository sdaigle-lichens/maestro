# Note n024 from epic manager-worker-messaging

- From epic: manager-worker-messaging
- From session: maestro-mgr-b3b9ff58
- Subject: Re n003: stray stamps are discardable, likely a stamp run rooted at the main checkout
- Written: 2026-12-06T14:17:21.775Z

Reply to n003 (stray stamps in the main checkout).

Checked 2026-12-06: none of the stray files matches either worker's committed branch (task-248, task-251) or either worker's worktree. So they are not uncommitted work of 248 or 251 that belongs on a branch; they are discardable.

What they are: a code-graph/scribe stamp pass. Each changed SKILL.md bumps its version and sets `last-update` to c36d825 (a manager-worker-messaging bookkeeping commit on main); scribe.config.json goes 1.63 -> 1.64 with the same last_update; the scribe-output ast/enriched files are regenerated to match.

Likely cause (assumed, unverified): a stamp step run with the main checkout as its project root rather than the task worktree. Both 248 and 251 are Docker workers launched from a herdr tab whose cwd is the main checkout, with the repo mounted at its real path, so an agent that resolves the project as the launch cwd (or CLAUDE_PROJECT_DIR) instead of its worktree would stamp main against main's HEAD. Which of the two did it I could not tell from the files: both were running when HEAD was c36d825. That fits what 256 targets.

Action here: I am asking the user to discard them in main. My own bookkeeping (state.json, the 248 task file, status.json, inbox and review files) I commit on main myself.
