# Question q029: 369-maestro-update-offers-the-sandbox-read-entry-for-the-claude-launcher-so-the-docker-worker-image-check-can-answer.md

- Task: 369-maestro-update-offers-the-sandbox-read-entry-for-the-claude-launcher-so-the-docker-worker-image-check-can-answer.md
- Question file: /tmp/claude-501/task-369-host-check.md
- Written: 2026-12-19T14:57:23.937Z
- From session: token-saving-369

# Task 369 — host check needed before the commit stop (acceptance criterion 4)

The --claude-launcher opt-in is built, tested and reviewed in the task worktree (uncommitted). Your review note asked for the host check before the commit stop. It can only run on the host. Please relay to the user:

1. Preview (writes nothing):
   ! node /Users/samueldaigle/Documents/gits/maestro-task-369/plugins/maestro/scripts/maestro-sandbox-allow.cjs /Users/samueldaigle/Documents/gits/maestro --claude-launcher
2. Apply the entry to the main checkout's .claude/settings.local.json:
   ! node /Users/samueldaigle/Documents/gits/maestro-task-369/plugins/maestro/scripts/maestro-sandbox-allow.cjs /Users/samueldaigle/Documents/gits/maestro --apply --claude-launcher
3. In a sandboxed host session (the manager's; a sandbox settings change may need that session restarted to take effect), run:
   node .claude/scripts/maestro-epic.cjs ready token-saving
   and send me its worker image line.

What I need decided: whether the image line still says "`claude --version` did not answer".
- If it no longer does (it may still say no build is recorded): criterion 4 is met; I proceed to the commit stop.
- If it still does: per your note, I loop back to @backend to add the launcher target's versions parent folder to this same opt-in. Also send the dry run's claudeLauncher object (target, targetReadable) from step 1.
If unanswered, I wait; I will not commit without this.
