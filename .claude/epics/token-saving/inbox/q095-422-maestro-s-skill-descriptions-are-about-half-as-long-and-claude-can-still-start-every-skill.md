# Question q095: 422-maestro-s-skill-descriptions-are-about-half-as-long-and-claude-can-still-start-every-skill.md

- Task: 422-maestro-s-skill-descriptions-are-about-half-as-long-and-claude-can-still-start-every-skill.md
- Question file: .claude/maestro-tasks/notes/422-check-rows-21-24.question.md
- Written: 2026-12-28T14:52:10.547Z
- From session: token-saving-422

# 422: please run the to-maestro-tasks rows of the check (rows 21 and 24)

The red-suite fix changed one description (to-maestro-tasks), and the check has a new row 24 for the word "visualize". On the host, in a terminal where you are logged in to Claude, run:

```
node /Users/samuel-d/Documents/gits/maestro-task-422/scripts/skill-choice-check.mjs --old 35f425958bda4ef6395ae285273b635df8646642 --rows 21,24
```

- It makes 4 `claude -p` runs (2 rows, old and new description each).
- It changes no files.
- Expected result: both rows pick to-maestro-tasks with the old and the new description.

The rest of your earlier run still counts (rows 0 to 20, 22 and 23): their descriptions and requests did not change.

The runtime refresh is **not** needed again. The fix changes only a SKILL.md description, a test and the check script, which sits outside the plugin. The plugin version stays 0.16.175.

What I need: the output of that run. Without it, I would not commit.
