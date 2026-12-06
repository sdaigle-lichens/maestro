# A worker under manager approval asks its manager its clarifying questions instead of the user

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Epic manager-worker-messaging. Goal: with Docker workers under `manager_approval`, the user stays out of the loop except for the escalation cases. Today such a worker still asks the user in its own pane for anything that is not an approval stop: a confidence-check clarification (score 0.7 to below 0.9) or stop (below 0.7), a design-check question, any start skill or step that says "ask the user". That includes the orchestrator's own stops for a HANDOFF label with no route ("stop and ask") and for an agent's `blocked` verdict. For `blocked`, the manager decides whether it can resolve it (for example a rerun, or a host-side step it can run) or must hand the user the exact step. Change that for every worker `manager_approval` covers, with no new setting; host workers and uncovered workers keep asking the user. (1) Such a question goes to the epic manager through the epic inbox as a new kind of entry, through a `maestro-epic.cjs` command, with the question in a file and never a free-typed pane message. The worker waits for the manager's `[manager message]` reply, and a command confirms the answer the host recorded, like review-verdict does. The answer is written into the task file (for example a `## Manager answers` section), so a resumed worker does not ask again. The worker waits even when the manager is closed: since 245 a closed manager can be reopened. (2) The manager skill answers from EPIC.md's decisions, the ticket and sibling results. It asks the user in its own session only for the existing escalation reasons (security finding, scope change, epic-decision conflict, outward-facing git, agent/skill/workflow/rules/settings change, second redirect), or when the epic does not settle the question, then relays the user's answer. An answer is never an approval: approval stops, records and escalations are unchanged. (3) In a covered worker, a hook refuses an AskUserQuestion that is not an approval stop (the review gate already recognizes the Commit/Merge shapes and the escalation marker), and its message names the command to ask the manager. Rely on the orchestrator's injected context and that hook, not on editing each start skill, so third-party skills that say "ask the user" are covered too. Code in epics.ts and the plugin entries, a hook, the orchestrator template and the manager skill text, tests, generated libs and mirrors, the rendered orchestrator, and a plugin version bump (patch unless a new hook event is registered).

## Acceptance criteria

- [ ] A covered Docker worker's confidence-check clarification reaches the manager as an inbox entry, and the worker continues on the manager's recorded answer without the user typing anything in its pane
- [ ] An unroutable HANDOFF label and a `blocked` verdict in a covered worker also go to the manager, not the user's pane
- [ ] The manager escalates to the user only for the listed escalation reasons or a question the epic does not settle, and relays the answer
- [ ] In a covered worker, a non-approval AskUserQuestion is refused with the command to use; approval stops still ask exactly as today
- [ ] Host workers and workers without manager_approval still ask the user, unchanged
- [ ] The answer survives a worker resume (it is in the task file)
- [ ] Full suite green, parity test green, plugin version bumped

## Touched surfaces

- apps/maestro/src/core/epics.ts and plugin-entries/maestro-epic.ts (new inbox entry kind and commands)
- a PreToolUse hook on AskUserQuestion in plugins/maestro/hooks and its .claude/settings.json registration (via refresh:runtime)
- the orchestrator template (Step 1 injected context) and the rendered .claude/skills/maestro/SKILL.md
- plugins/maestro/skills/maestro-manager/SKILL.md (shared with 248, 249, 247)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK, merge order: 248, then 249, then this task, then 247; each later one rebases and bumps again

## Blocked by

None — can start immediately
