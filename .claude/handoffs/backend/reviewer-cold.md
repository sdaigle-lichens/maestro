```json
{
  "task_file": "<path of the active task file, .claude/maestro-tasks/NNN-*.md>",
  "direction_brief": "<path of the manager review's direction brief, the round's review file>",
  "plan_review_notes": "<path of the task's plan-review notes, or null when it has none>",
  "diff_range": "<base>..HEAD, the range the cold review reads (uncommitted work included when it ends at HEAD)"
}
```

Only these four paths. No summary of the change, no design notes, no areas of concern: the cold review reads the diff without the builder's account of it.
