# Report r035: 344-maestro-update-runs-end-to-end-in-a-sandboxed-session-with-at-most-one-command-the-user-types.md

- Task: 344-maestro-update-runs-end-to-end-in-a-sandboxed-session-with-at-most-one-command-the-user-types.md
- Written: 2026-12-18T12:18:05.731Z
- From session: install-update-hygiene-344

Blocked in merge turn (task 344): `tested` REFUSED — the worktree still has the unstaged .claude/settings.json change (the refresh's local-hook fallback, excluded per q002). The container cannot write .claude/settings.json, so the user must restore it on the host:

! git -C /Users/samueldaigle/Documents/gits/maestro-task-344 restore .claude/settings.json

Merge of 8de54466 is done (HEAD 44c9c722). Once restored I re-run `tested --base 8de54466...` and then request the merge approval.
