# Question q012: 343-after-the-manager-sidebar-epic-the-relay-cuts-from-338-are-checked-against-real-runs-and-the-deferred-cuts-are-re-evaluated-2.md

- Task: 343-after-the-manager-sidebar-epic-the-relay-cuts-from-338-are-checked-against-real-runs-and-the-deferred-cuts-are-re-evaluated-2.md
- Question file: /Users/samueldaigle/Documents/gits/maestro-task-343/.claude/maestro-tasks/notes/343-question-choices.md
- Written: 2026-12-18T17:22:54.986Z
- From session: token-saving-343

# 343: which deferred relay cuts to build? (the user's choice, item by item)

Ranked list (full reasoning: /Users/samueldaigle/Documents/gits/maestro-task-343/.claude/maestro-tasks/notes/343-deferred-candidates.md; evidence: /Users/samueldaigle/Documents/gits/maestro-task-343/.claude/maestro-tasks/notes/343-relay-evaluation.md)

1. **O5, narrowed to p019**: recommended **build**. `plan` refuses a `mark-task-done` step (a non-agent step that is never auto-marked and never blocks `done`). This slip made the first `done` fail 4 times (p005, p008, p009, p019). The rest of O5 (auto-marking steps done) is left out. Cost: one plugin-entry change, a test, a patch bump and a regenerate.
2. **1b**: recommended **don't build**. 1c already cut this relay to one call, and the records show the worker hearing back about 5 s after the answer was recorded. No collision with 269's key presses (those go to the manager's pane). The remaining risk is typing into a worker pane while it shows a menu, and 1b would put a herdr spawn inside the hook that signs approval records.
3. **O4**: recommended **don't build**. It first needs a test that SubagentStop output reaches the orchestrator, and nothing shows the step is needed.
4. **#6**: recommended **don't build**. No host worker ran after 338. If it is built later, the receiving manager writes the record, and a test event that was sent but not received never counts.
5. **O2**: recommended **don't build**. Commands written into the skills at update time can go stale, and the saving was never measured.

What I need decided: build or don't build, for each of O5, 1b, O4, #6 and O2.
If unanswered, I would assume: build only O5 (the narrowed version) and record the other four as "don't build".
