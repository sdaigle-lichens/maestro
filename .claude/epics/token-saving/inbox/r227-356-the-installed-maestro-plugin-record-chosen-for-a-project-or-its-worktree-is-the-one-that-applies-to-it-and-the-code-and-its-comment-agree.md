# Report r227: 356-the-installed-maestro-plugin-record-chosen-for-a-project-or-its-worktree-is-the-one-that-applies-to-it-and-the-code-and-its-comment-agree.md

- Task: 356-the-installed-maestro-plugin-record-chosen-for-a-project-or-its-worktree-is-the-one-that-applies-to-it-and-the-code-and-its-comment-agree.md
- Written: 2026-12-19T19:57:22.092Z
- From session: token-saving-356

Merge request: 356-the-installed-maestro-plugin-record-chosen-for-a-project-or-its-worktree-is-the-one-that-applies-to-it-and-the-code-and-its-comment-agree.md

- **Commit:** 502c1c8050e10842fa02dca328fac87d1c46764e, the tip of task-356. It contains d5d430bc (the fix) and da8f576a (the base you handed over).
- **Approvals:** the merge stop is APPROVED by the user's recorded answer for this commit (approval-check).
- **Full verification:** green on 502c1c80 (`tested --base da8f576a`, `pnpm verify` exit 0). Full verification green on it.
- **Version rule:** every change under plugins/maestro bumps plugin.json's patch. This branch sets 0.16.139 over the default branch's 0.16.138. If 350 or 355 lands first, the patch needs a re-bump and refresh:runtime a rerun.
- **Host-run files changed (host-run-change):** `.claude/skills/installing-maestro`, `.claude/skills/updating-maestro`, `.claude/scripts/lib/maestro-epic.cjs`, `.claude/scripts/lib/maestro-skill-availability.cjs`, `.claude/maestro.json`, and plugin libs.

**Run on the host, in the main checkout /Users/samueldaigle/Documents/gits/maestro:**

    node .claude/scripts/maestro-task-status.cjs excluded merge '356-the-installed-maestro-plugin-record-chosen-for-a-project-or-its-worktree-is-the-one-that-applies-to-it-and-the-code-and-its-comment-agree.md'

It prints the exact `!` line to run. Please send me the output, including its VERIFY line.
