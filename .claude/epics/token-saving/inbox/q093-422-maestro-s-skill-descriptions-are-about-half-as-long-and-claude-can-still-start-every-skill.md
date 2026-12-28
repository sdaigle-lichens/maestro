# Question q093: 422-maestro-s-skill-descriptions-are-about-half-as-long-and-claude-can-still-start-every-skill.md

- Task: 422-maestro-s-skill-descriptions-are-about-half-as-long-and-claude-can-still-start-every-skill.md
- Question file: .claude/maestro-tasks/notes/422-check-row23.question.md
- Written: 2026-12-28T14:27:04.007Z
- From session: token-saving-422

# 422: rerun row 23 of the skill-choice check (user run, needs a Claude login)

Blocked until it runs: the commit request and the merge. All steps passed on the final code: the code review, the cold review, the test step (8 files, 120 tests green) and the docs step.

## Cause of row 23's error
A bug in the check script, not the login. The script searched the whole output for `api_error`, which is on every result message. It now reads only the run's final result message:
- a Skill call shows the skill;
- a normal end with no Skill call shows `none`;
- a real failure shows `error: <the run's own reason> (<codes>)`. This includes a status code alone, which was a defect found and fixed in round 4.

apps/maestro/test/core/skill-choice-check-422.test.ts tests the none case and the failure cases separately (13 tests).

## Command (on the host, from the main checkout, against the task worktree)
```
! node /Users/samuel-d/Documents/gits/maestro-task-422/scripts/skill-choice-check.mjs --old 35f425958bda4ef6395ae285273b635df8646642 --rows 23
```

## Claude calls, model and files
- **Calls:** 2 runs of `claude -p` (row 23 with the old text and with the new). Each run is one model turn, and the Skill call is denied by a hook. The runs use the default model of the user's login, unless `--model <id>` is added.
- **Files written outside the project:** the same as before. A scratch folder `$TMPDIR/skill-choice-check-*`, deleted at the end, and what Claude Code writes on every start: `~/.claude.json` and its backups, `~/.claude/plugins/store/`, `~/.claude/session-env/<session>/`, `~/.claude/debug/` and `~/.cache/claude-cli-nodejs/<key>/`.

## What a pass looks like
Row 23 shows `none` in both the old and the new column, and "same" is yes. An `error: ...` cell now names the real reason.

## Rows 0 to 22 stay valid
Their requests, the `claude` flags, the deny hook and every SKILL.md description are unchanged, and their result comes from the Skill call, which is read the same way as before. No repeat is needed.

## If the script changes after this run
- A change to the requests, the flags, the hook or a SKILL.md description means the run must be repeated.
- A change to comments only does not.

## What I would otherwise do
Wait. I will not ask to commit until the result is back. The output of both runs goes in the merge request.
