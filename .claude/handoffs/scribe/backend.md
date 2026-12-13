```json
{
  "changes_needed": ["<file:line - the exact change to application code, a generated file's source or a published plugin doc, and what the scribe found that requires it>"],
  "test_edits_that_follow": ["<test file:line - the edit that follows from a change above, or 'none'>"],
  "documentation_files_changed": ["<list, or 'none'>"],
  "documentation_left": ["<what the scribe still has to write once the change is in, or 'none'>"],
  "first_request_this_task": "<true; the scribe asks for a change at most once per task, so a second need is reported as a known gap instead>"
}
```