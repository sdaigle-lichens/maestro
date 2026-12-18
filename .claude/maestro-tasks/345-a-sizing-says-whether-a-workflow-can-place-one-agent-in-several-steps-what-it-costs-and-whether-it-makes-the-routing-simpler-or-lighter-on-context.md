# A sizing says whether a workflow can place one agent in several steps, what it costs, and whether it makes the routing simpler or lighter on context

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today a Maestro workflow may place each agent at most once (a deliberate rule from task 041): HANDOFF routing, the hand-off templates, channel lanes, lane delivery at subagent start, resume targets, the subagent log origin, the desktop canvas and the config validator all key a step by its agent type, so two steps of one agent would merge. The team meeting wants a second, cold review step by the same reviewer agent (after the manager review, before tests), and the user asked whether lifting the rule could also simplify that code and load less context. Produce a written sizing for the user, no implementation: every place in the runtime, the plugin scripts, the hooks, the rendered orchestrator and the desktop app that keys a step by agent type (including the scattered agent-name keying in the core, which one instance-key resolver might replace); for each, what would change if steps were keyed by workflow instance instead, with a rough size. It must cover the exact pair the cold review would collide on: the existing builder-to-reviewer hand-off template, its lane file, lane delivery at start, and a resume of the earlier reviewer. For each option, say where the instance identity comes from at subagent start (the hook receives only the agent type and agent id), how it answers 041's note against making the runtime instance-aware by passing the instance through the prompt, and how it tells apart two subagents of the same type dispatched in parallel. Also size where a check that the diff touches guard, approval or hook code would run (a script matching the diff against a file list, not the builder's choice and not orchestrator prose), and recommend its location: (a) a project-only script outside the plugin mirrors reading a plain file list kept beside the guard-design skill, or (b) a generic plugin feature where the workflow config names the project's file list (a plugin patch bump), whether each option removes or adds code, duplication and injected text (with measured counts where possible), and what an older runtime does with a workflow that places one agent twice. Give two or three options with a recommendation, including the fallback of a dedicated read-only project agent whose findings reach the builder through a channel file confined by the channel write guard. Then ask the user to choose, record the choice in the note, and amend the cold review task's text to match before this task is marked done.

## Acceptance criteria

- [ ] A sizing note under .claude/maestro-tasks/notes/ lists every place that keys a workflow step by agent type, each with a file path, what it does with the type, and what instance keying would change there
- [ ] The note covers the builder-to-reviewer template, lane file, lane delivery at start and resume, and says how each option keeps the cold review from receiving the builder's payload
- [ ] Each option states where the instance identity comes from at subagent start, how it handles 041's note and parallel dispatch of one agent type, an estimated size (files and rough lines), whether it removes or adds code and injected context, and what an older runtime does with it
- [ ] The note says where the guard-diff check runs, recommends option (a) or (b) for its location, and says who owns its file list
- [ ] The user's choice is recorded in the note, and the cold review task's text is amended to match, before this task is marked done
- [ ] No source, config, agent, skill or plugin file changes besides the note and the amended task file

## Touched surfaces

- .claude/maestro-tasks/notes/ (new sizing note)
- the cold review task file (amended by the manager after the user's choice)
- reads only: apps/maestro/src/core, apps/maestro/src/renderer, plugins/maestro/scripts, .claude/handoffs; parallel OK with 342 (no shared file; cite file paths, not line numbers, since 342 changes relay code)

## Blocked by

None — can start immediately
