# Question q079: 410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.md

- Task: 410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.md
- Question file: .claude/maestro-tasks/notes/410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.question.md
- Written: 2026-12-27T00:53:28.628Z
- From session: token-saving-410

# 410: @test blocked writing the acceptance test file (needs the user's decision)

**Blocked agent:** @test. **Target:** apps/maestro/test/core/merge-turn-handover-410.test.ts (not on disk; no tests ran; nothing committed).

**Exact block text** (this time Maestro's own landing gate, a PreToolUse:REPL hook, not the auto-mode checker that blocked @backend):

> PreToolUse:REPL hook error: Maestro landing gate: No matching approval: no approval record exists for this stop yet. Do not ask the user. Run `node .claude/scripts/maestro-epic.cjs approval-request --task "410-giving-a-docker-worker-the-merge-turn-also-records-its-commit-approval-so-it-asks-for-none-before-bringing-in-main.md" --stop "merge" --commit <sha> ...` ... The script did not run, so none of its assignments or calls happened.

**Why:** the REPL script that wrote the file carried the fixture's git merge / merge --continue / commit -m strings spelled out in full (per your direction). The landing gate judged those strings as a merge the worker was running, though the script only writes them into a file. Nothing was rephrased, split or moved.

**Conflict to settle:** guard-design testing rule 2 says to build fixtures from pieces so the guard does not judge the test file; your direction says spell every command out in full (auto mode objected to the pieces). Each form is blocked by one checker.

**Decision needed (user's):** one of
1. Allow the file to be written with the commands in full (the user writes it, or approves a way the gate lets it through).
2. Allow the pieces form (guard-design rule 2), accepting that auto mode may block it again for the user to approve.
3. Something else, e.g. a follow-up ticket for the landing gate to judge a REPL script by its effect, not by command text inside a file write.

**If unanswered:** I wait; no commit request and no further steps without these tests. The rest of the plan (@reviewer, @scribe) is not started.
