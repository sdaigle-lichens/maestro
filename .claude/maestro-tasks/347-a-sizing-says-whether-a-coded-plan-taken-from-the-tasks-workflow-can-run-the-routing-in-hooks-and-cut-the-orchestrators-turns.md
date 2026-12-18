# A sizing says whether a coded plan taken from the task's workflow can run the routing in hooks and cut the orchestrator's turns

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The user's idea, raised during 345's sizing: `/to-maestro-tasks` writes a workflow into each task it creates (for example a `## Workflow` section naming one of the project's workflows), and when `/maestro` starts on that task a Maestro hook or script builds the plan from that workflow's graph, falling back to the default workflow when the task names none. The plan then becomes coded state that hooks read and advance, instead of bookkeeping the orchestrator model does by hand. Two hoped-for gains: (1) step identity: a hook knows the current step from the live plan, so two steps on one agent type could be told apart without forks or a step tag in the prompt; (2) fewer orchestrator turns: hooks take over the per-step bookkeeping (`plan` and `plan-step` calls, the resume-target lookup, matching a `HANDOFF:` line to its edge, `handoff-issues`) and hand the model its next action, while the model still makes every `Task` and `SendMessage` call (a hook cannot spawn a subagent). Produce a written sizing for the user, no implementation, in the shape of 345's note (`.claude/maestro-tasks/notes/345-sizing.md`).

**The rule this changes.** The published `/to-maestro-tasks` skill (`plugins/maestro/skills/to-maestro-tasks/SKILL.md`, the `whatToBuild` guidance) says not to name agents or workflows in a task, because choosing the workflow is the orchestrator's job; the orchestrator template's Step 2 picks it at run start, against the workflows that exist then. Name that rule and compare three forms: the task's workflow as binding; as a hint the orchestrator may override (and reports when it does); and no field at all, with the plan built from the workflow Step 2 records. Weigh a workflow going stale between writing and running, and the skill shipping to projects whose workflows the writer does not know. The fallback for no name already exists (`resolveWorkflowName` in `plugins/maestro/scripts/maestro-set-session-workflow.cjs` picks the first configured workflow, else `default`); do not size it as new. The gap is that a given name is never checked against `.claude/maestro.json`: size that check and a fallback that says so, never silently.

**Measure before estimating.** From the orchestrator's tool lines in `.claude/maestro_sessions/*/log.jsonl` (by `origin`) and the per-run totals in `.claude/maestro-metrics/metrics.json` (written by `run-metrics.ts`), count the orchestrator's tool calls per agent step on two or three real Backend runs, split into dispatch calls and bookkeeping calls. Measure the orchestrator template's routing text that would move into code (bytes per section of `plugins/maestro/templates/maestro/SKILL.md`). Count the plugin bump and `pnpm refresh:runtime` cost of a STEPS-region change.

**Size each part**: the task-file field and `/to-maestro-tasks`'s change; where the plan is built (a `UserPromptSubmit` hook, the step-1 gate script, or a `maestro-task-status.cjs` command) and what owns it; which hook event writes the next action into the orchestrator's context, for a fresh `Task` and for a `SendMessage` resume, with evidence (an existing Maestro hook doing it, or the hook documentation). Today `SubagentStop` runs only `maestro-subagent-log.js` and may not reach the parent's context; `PostToolUse` on the dispatch tool is a candidate. Also: how loop-backs, conditional steps (such as 346's script-decided cold review), parallel dispatch (a fullstack frontend and backend pair), a containerized worker, and a run with no recorded plan behave; what the orchestrator still decides by judgement (a fullstack fix's builder, human-review corrections, a FAIL label matching no single edge); and what an older runtime and an older task file without the field do.

**Review stops stay the model's and the user's.** The human-review gate reads the same plan (`currentReviewStop`), and `done` refuses while a planned step is unfinished. For each option, say how a hook can never mark a `manager review` or `human review` step done, and how the rule that a loop-back keeps a passed manager review survives hook-driven resets. State the other failure mode plainly: a plan marked late or wrongly gives a subagent the wrong step's context. Say what refuses or reports that, instead of letting it pass silently.

**Options.** Give two or three, for example: plan-only bookkeeping in hooks; plan plus hook-driven next-action injection; plan-step keying replacing agent-type keying. For each: files, rough lines, measured or estimated turns saved per run, and injected text added or removed. For the keying option, say how plan-derived identity avoids the silent failure 041 warned of (identity carried through the prompt, `.claude/maestro-tasks/041-guard-and-guide-duplicate-agent-types-in-a-workflow.md`), in particular under parallel dispatch, and whether it would replace or coexist with the renamed-fork approach 345 chose and 346 builds. Recommend one, then ask the user to choose and record the choice in the note before this task is marked done.

## Acceptance criteria

- [ ] A sizing note under .claude/maestro-tasks/notes/ measures the orchestrator's tool calls per step on at least two real runs from the session logs, split into dispatch and bookkeeping, and the orchestrator template's routing text by section
- [ ] The note names the `/to-maestro-tasks` rule it would change and compares a binding field, a hint field and no field
- [ ] The note sizes the workflow-name check (not the existing no-name fallback), plan construction, and the hook event that reaches the orchestrator's context for a `Task` and a `SendMessage` resume, each with file paths, rough lines and evidence for the event
- [ ] The note covers loop-backs, conditional steps, parallel dispatch, a containerized worker, a run without a plan, a missing or renamed workflow, and older runtimes and task files
- [ ] The note states what the model still decides, how no option lets a hook complete a `manager review` or `human review` step (the passed-manager-review rule on loop-back included), and what refuses or reports a plan marked late or wrongly
- [ ] Two or three options are compared on size, turns saved and injected context; the keying option addresses 041's warning, parallel dispatch, and its relation to 345's forks; a recommendation is given and the user's choice is recorded in the note before this task is marked done
- [ ] No source, config, agent, skill or plugin file changes besides the note

## Touched surfaces

- .claude/maestro-tasks/notes/ (new sizing note)
- reads only: apps/maestro/src/core (success-path, handoff-routes, agent-runs, resume-delivery, run-metrics, tasks), plugins/maestro/scripts (task-status, step-1 gate, set-session-workflow, inject-agent-context, subagent-log, handback-gate), plugins/maestro/hooks/hooks.json, plugins/maestro/templates/maestro/SKILL.md, plugins/maestro/skills/to-maestro-tasks, .claude/maestro_sessions/*/log.jsonl, .claude/maestro-metrics/metrics.json
- not linked to any epic (user's choice)

## Blocked by

None — can start immediately
