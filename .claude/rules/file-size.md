# File size

A recommendation, not a gate. A source file over 1,500 lines, or one holding two concerns a task
would touch separately, should be split by concern rather than grown further. A task that adds to such
a file should move one whole concern out to a named module in the same change when that is cheap, or
say in its report why it did not. Splitting is never a reason to fail or block a task.

- Split by concern, not by size: each new module holds one group a task reads on its own.
- Move code without changing behaviour; tests change only their import paths.
- No import cycles: the new module imports from the old file, never the other way round.
- A split of a file listed in `.claude/skills/guard-design/guarded-files.txt` adds each new module there.
- A split of a `plugin-entries` import graph rebuilds the plugin libs and keeps every export.
- Generated files (`plugins/*/scripts/lib/`) and test files are exempt.

The ranked list of files worth splitting is `.claude/maestro-tasks/notes/368-large-files.md`.
