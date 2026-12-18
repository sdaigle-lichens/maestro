# Task 357: host refresh needed before the commit stop

The plugin changes for task 357 are complete: plugin.json 0.16.122, plugin libs regenerated, reviewed. This container cannot write .claude/scripts or .claude/settings.json, so the mirrors are stale. The parity test fails only on the two .claude/scripts/lib mirror checks (maestro-session.cjs, maestro-epic.cjs).

Please have the user run this on the HOST, pasted with !, exactly:

    pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-357 refresh:runtime

(Plain `pnpm refresh:runtime` would refresh the main checkout instead.)

What I need: an answer once it has run (OK, or its output if it failed). Then I re-run the parity test and the affected tests, and only then send the commit request.

If unanswered: I wait. I won't commit with stale mirrors.
