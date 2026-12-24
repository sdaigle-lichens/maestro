# A documented command sequence is checked against the code before hand-off

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Extend the `consumers` rule in this repository's backend-to-test hand-off template. When a change adds or changes a command sequence in a skill or reference file, each new or changed command whose behaviour this repository's own scripts define, and that can run on a temp project, gets one row, checked against the code that runs it, including what a second call on the same item does. Other commands (git push, gh, a command handed to the user) and unchanged ones need no row. In task 397, only the reviewer caught a documented command that refuses a second call. This is a text change to the project's own template only; the hand-off seeds shipped to other projects do not change.

## Acceptance criteria

- [ ] The template states this rule, with both exclusions (commands that cannot run on a temp project or are not this repository's own, and unchanged commands).
- [ ] `"consumers": []` stays right when nothing qualifies.
- [ ] The template's JSON block and the hand-off seeds shipped to other projects are unchanged.

## Touched surfaces

- .claude/handoffs/backend/test.md
- No published plugin file, so no plugin version bump

## Blocked by

None — can start immediately
