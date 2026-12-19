# Question q034: 372-the-refresh-hand-off-costs-less-one-shorter-instruction-to-the-worker-one-combined-request-when-several-are-waiting-and-briefs-are-encouraged-to-stay-around-2-kb.md

- Task: 372-the-refresh-hand-off-costs-less-one-shorter-instruction-to-the-worker-one-combined-request-when-several-are-waiting-and-briefs-are-encouraged-to-stay-around-2-kb.md
- Question file: /tmp/claude-501/q-372-refresh.md
- Written: 2026-12-19T15:47:58.884Z
- From session: token-saving-372

Refresh request for task 372 (merge turn; the edits are final: merged 0ff3bc0a, re-trimmed the manager SKILL.md to 79533 chars and 12647 words, and plugin.json is at 0.16.133). Please ask the user to run this on the host:

! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-372 refresh:runtime

Needed because the container cannot write .claude/scripts or .claude/settings.json, and the rendered .claude/skills/maestro/SKILL.md is stale (parity, refresh-runtime-script and orchestrator-template-commands fail only on that). Once it has run, I re-run the parity test and the affected tests, commit the merge-turn fixes plus the rendered file (that commit needs its own approval), then run tested --base 0ff3bc0a.
If unanswered I wait; I won't commit with a stale render.
