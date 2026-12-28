# Question q092: 422-maestro-s-skill-descriptions-are-about-half-as-long-and-claude-can-still-start-every-skill.md

- Task: 422-maestro-s-skill-descriptions-are-about-half-as-long-and-claude-can-still-start-every-skill.md
- Question file: .claude/maestro-tasks/notes/422-check-command-run.question.md
- Written: 2026-12-28T14:16:34.445Z
- From session: token-saving-422

# 422: run the skill-choice check before the merge (user run, needs a Claude login)

Blocked until it runs: the commit request and the merge. The cold review, test and code review steps all passed on the final code, and the docs step is running now. The check script itself does not change in the docs step.

## Command (on the host, from the main checkout, against the task worktree)
```
! node /Users/samuel-d/Documents/gits/maestro-task-422/scripts/skill-choice-check.mjs --old 35f425958bda4ef6395ae285273b635df8646642
```
- `--old` is the commit before this change, so it must be passed explicitly.
- Optional: `--model <id>` pins the model. Without it, each run uses the Claude Code default model of the user's login.

## Claude calls
48 runs of `claude -p`: 24 requests, each sent once with the old plugin text and once with the new. Each run is one model turn (`--max-turns 1`). The only tool is Skill, and a PreToolUse hook denies that call, so nothing a request asks for is carried out: no commit, merge, install or file change in the project. Runs are not saved as sessions (`--no-session-persistence`).

## Files outside the project it may write
- a scratch folder `$TMPDIR/skill-choice-check-*` (two copies of the plugin), deleted at the end
- what Claude Code writes on every start: `~/.claude.json` and its backups in `~/.claude/backups/`, `~/.claude/plugins/store/`, `~/.claude/session-env/<session>/`, `~/.claude/debug/` and `~/.cache/claude-cli-nodejs/<key>/`

## What a pass looks like
A table with the columns request, expected skill, old choice and new choice. It passes when, for every row:
- the old choice and the new choice are the same skill;
- the near-miss pairs are told apart (land-the-task vs land-the-task-with-pr, create-workflow vs update-workflow);
- the ordinary coding request starts no skill on either side.

Any `error` cell (not logged in, the API refused) means the run is invalid, not a pass. A row whose old and new choices differ is either fixed or accepted by the user.

## If the script changes after the run
- A change to the requests, the flags or the hook means the run must be repeated.
- A change to comments only does not.
- A change to any SKILL.md description means the run must be repeated.

## What I would otherwise do
Wait. I will not commit or ask for the merge until the run's output is back. Its output goes in the merge request.
