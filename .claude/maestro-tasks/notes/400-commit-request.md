# Commit request: task 400

Task: 400-a-documented-command-sequence-is-checked-against-the-code-before-hand-off.md (epic post-399-fixes)
Worker: post-399-fixes-400. Branch: task-400. HEAD before the commit: 9d825df86915a33617383d3663b2278130af92f2 (= MAESTRO_WORKER_BASE)

## Exact commit message

```
docs(handoffs): check documented command sequences against the code before hand-off (400)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Files changed

- modified `.claude/handoffs/backend/test.md`: 1 insertion, 1 deletion. Only the `consumers` prose paragraph changed.

## Acceptance criteria

- **Rule stated, with both exclusions:** met. Added text: "If the change adds or changes a command sequence in a skill or reference file, each new or changed command whose behaviour this repository's own scripts define and that can run on a temp project gets one row, checked against the code that runs it, including what a second call on the same item does. Excluded: commands that cannot run on a temp project or are not this repository's own (git push, gh, a command handed to the user), and unchanged commands, which need no row."
- **`"consumers": []` stays right when nothing qualifies:** met. The closing sentence now reads: "Use `"consumers": []` when no other actor reads anything new and no command qualifies for a row."
- **JSON block and shipped seeds unchanged:** met. The diff hunk covers only the prose line, and `git diff --stat -- plugins` is empty.

## What was run, with the result

- `git diff` on the worktree: the only change is the one prose line in `.claude/handoffs/backend/test.md`.
- `git diff --stat -- plugins`: empty, so no seed changed and no plugin version bump is needed.
- No tests cover this text, so none were run. Full verification left to the landing.

Workflow: Documentation (@scribe). Post-mortem item p001 recorded.
