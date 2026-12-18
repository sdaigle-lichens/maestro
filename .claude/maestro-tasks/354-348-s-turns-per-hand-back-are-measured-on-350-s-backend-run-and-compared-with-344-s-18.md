# 348's turns per hand-back are measured on 350's Backend run and compared with 344's 18

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Note-only, closing task 348's last acceptance criterion. Read .claude/maestro-tasks/notes/347-sizing.md first: it measured 344's run (18 model turns, up to 7 waiting on a lookup) from its session log. Using the same method, count the orchestrator's model turns per hand-back in task 350's run, from the copy of 350's session folder (log.jsonl and session.json) the manager saves under .claude/maestro-tasks/notes/ before 350's merge. List interruptions (manager questions, host refreshes) separately and leave them out of the per-hand-back figure. For each hand-back, say whether the next-action hook fired: its run appears in session.json's settled_runs and the log shows no orchestrator `next` call for it; name the orchestrator transcript as the stronger source if it can be reached. Write the result as a new note and add a one-line pointer in 347's note. First check the two preconditions the manager handled: the installed maestro plugin was at or above 0.16.121 for 350's run (recorded in EPIC.md), and the session-folder copy exists. If either is missing, say so in the note and stop instead of measuring the fallback path.

## Acceptance criteria

- [ ] A new note gives turns per hand-back for 350's run beside 344's, with interruptions listed apart
- [ ] The note says for each hand-back whether the next-action hook fired, and from which source
- [ ] 347's note has a pointer line to the new note
- [ ] If the plugin precondition or the session-folder copy is missing, the note says so and nothing is measured

## Touched surfaces

- .claude/maestro-tasks/notes/ (new note, pointer line in 347-sizing.md)
- parallel OK with the guard-list and refresh tasks

## Blocked by

- `350-a-renamed-fork-keeps-its-template-s-role-handoff-templates-and-report-format-and-a-project-agent-such-as-test-or-scribe-can-be-forked.md`
