# Question q020: 357-a-background-agent-s-hand-back-routes-on-its-own-handoff-label-not-on-the-label-with-the-notification-s-closing-tag-stuck-to-it.md

- Task: 357-a-background-agent-s-hand-back-routes-on-its-own-handoff-label-not-on-the-label-with-the-notification-s-closing-tag-stuck-to-it.md
- Question file: .claude/maestro-tasks/notes/357-q-refresh-runtime.md
- Written: 2026-12-18T21:29:00.828Z
- From session: token-saving-357

# Task 357: host refresh needed before the commit stop

The plugin changes for task 357 are complete: plugin.json 0.16.122, plugin libs regenerated, reviewed. This container cannot write .claude/scripts or .claude/settings.json, so the mirrors are stale. The parity test fails only on the two .claude/scripts/lib mirror checks (maestro-session.cjs, maestro-epic.cjs).

Please have the user run this on the HOST, pasted with !, exactly:

    pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-357 refresh:runtime

(Plain `pnpm refresh:runtime` would refresh the main checkout instead.)

What I need: an answer once it has run (OK, or its output if it failed). Then I re-run the parity test and the affected tests, and only then send the commit request.

If unanswered: I wait. I won't commit with stale mirrors.
