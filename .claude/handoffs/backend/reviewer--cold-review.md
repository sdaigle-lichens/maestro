```json
{
  "task_file": "<path of the active task file, .claude/maestro-tasks/NNN-*.md>",
  "direction_brief": "<path of the manager review's direction brief, the round's review file>",
  "plan_review_notes": "<path of the task's plan-review notes, or null when it has none>",
  "diff_range": "<base>..HEAD, the range the cold review reads (uncommitted work included when it ends at HEAD)",
  "broken_tests": "<path of .claude/maestro-tasks/<active_task without .md>.broken-tests.md, which the orchestrator writes with only your brokenTests list and your test run (command, result, tree); null when you listed no broken test>"
}
```

Only these paths. No summary of the change, no design notes, no areas of concern: the step reads the diff without the builder's account of it.
