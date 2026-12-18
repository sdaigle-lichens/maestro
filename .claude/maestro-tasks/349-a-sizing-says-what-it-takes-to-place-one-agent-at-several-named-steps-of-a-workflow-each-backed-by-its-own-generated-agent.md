# A sizing says what it takes to place one agent at several named steps of a workflow, each backed by its own generated agent

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Sizing only: no implementation. Write a note under .claude/maestro-tasks/notes/ in the shape of notes/345-sizing.md and notes/347-sizing.md.

The user wants one agent placed at several named steps of one workflow, for example backend, then reviewer as "cold review", then test, then reviewer as "full review", then scribe, for convenience and safety. It already works today with a hand-made fork (346's reviewer-cold). The proposal recorded in the 347 note (section "The user's second goal"): step names mapped to generated agents. The user places an agent several times and names each step; Maestro generates one project agent per extra step from that agent's template (e.g. reviewer--cold-review), kept up to date like the orchestrator and never hand-edited, with a fork record so the channel write guard and the drift script recognise it by its template. The generated name is the step's identity, because the start hook receives only the agent's name; this is why guessing the step from the plan was rejected. Read the 347 note's "Scope for the new task" list first, and 345's note (options A and B and the user's choice).

Size each item: the generated name scheme; generating from an agent that is already a project agent (forking refuses one today, and test and scribe are project agents in this repository); handoff and report templates for each generated agent, generated or falling back to the template's pair; every role lookup that keys on an agent name resolving through the template instead (test hints, report seeds, the scribe gap path, run metrics, the drift script's core-agent set); the duplicate-agent validators and the canvas and instance picker re-keyed on step name; agents being loaded only at session start, so a running session or an older worktree cannot dispatch a newly generated one (what refuses, and what the user is told); older runtimes that name an agent with no file; per-step overlays (a cold review gets no builder notes); migrating 346's reviewer-cold; and whether plugin agents become templates only for every instance (345's option B) or only reused steps are generated. Say what stays unsolved (two runs of the same step in parallel) and confirm the 347 coded plan and next-action hook need no change.

Give two or three options with files, rough lines and what each removes or adds for the user, recommend one, then ask the user to choose and record the choice in the note before this task is marked done.

## Acceptance criteria

- [ ] A sizing note exists under .claude/maestro-tasks/notes/ covering every item of the 347 note's "Scope for the new task" list, with file and line references checked against the code
- [ ] The note says what generating from a project agent (test, scribe) requires, and what refuses dispatch of a generated agent that the running session has not loaded
- [ ] The note states what stays unsolved (two runs of the same step at once) and whether the 347 coded plan and next-action hook need any change
- [ ] Two or three options are compared on files, rough lines and user-facing effect; one is recommended; the user's choice is recorded in the note before this task is marked done
- [ ] No file other than the note changes

## Touched surfaces

- .claude/maestro-tasks/notes/ (new sizing note only)
- parallel OK with the next-action build task: reads only

## Blocked by

None — can start immediately
