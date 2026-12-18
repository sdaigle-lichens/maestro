```json
{
  "files_added_removed_renamed": ["<list, or 'none'>"],
  "what_changed": ["<file:area — summary of the change>"],
  "design_decisions": ["<decision and rationale, or 'none'>"],
  "consumers": ["<output (command or hook and its line, record or value)> — <exact text per branch> — <reader and where it runs> — <reader's next action per branch>, or 'none'"],
  "sibling_sites": ["<other file:function that writes or reads the same text or value> — <updated | unchanged: why>, or 'none'"],
  "areas_of_concern": ["<spot the reviewer should scrutinize, or 'none'>"],
  "fixes_requested_after_review": ["<only when you end with the re-review label: the request (who asked, what for) => the fix. One re-review per request: with no new request since your last hand-off, never use that label. Else 'none'>"]
}
```
