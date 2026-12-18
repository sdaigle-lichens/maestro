# After each hand-back the orchestrator gets its next action from code instead of looking it up

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today the orchestrator spends about 7 of 18 turns in a Backend run looking things up between hand-backs: reading the plan, judging the hand-back, finding the route and the agent to resume. Move that routing into code and hand the orchestrator its next action with each report, as recorded in the user's choice (option B+, built as B first) in .claude/maestro-tasks/notes/347-sizing.md; read that note first, it is the design.

B first: when the session's workflow is recorded, the plan is built in code from the workflow's success path (the orchestrator no longer types step labels), after a workflow-name check that refuses an unknown name and lists the existing ones, except when no workflows are configured. Re-recording the same workflow keeps the existing plan; a real switch rebuilds it and says so. The plan logic (including the loop-back reset that keeps a passed manager review) moves into shared core code used by the task-status CLI, a new `next` command and the hook. `next` settles any interim hand-back, prints the hand-back issues and the plan, and exactly one action line: NEXT (a fresh dispatch or a resume with what to deliver), STOP (manager or human review), RUN (a step decided by a project script, such as the cold-review check), WAIT (a parallel agent still running) or ASK (no single route). A run with no plan is loud, never silent.

Then the hook: one new script on the existing UserPromptSubmit event. Measured live (probe logs in the note): every subagent report reaches the orchestrator as a new turn on which UserPromptSubmit fires, in both report formats (agent-message from=<id>, and task-notification with task-id under Code Mode), and the SubagentStop hook runs in no fixed order with it. So the hook reads the agent id from its own input, looks up the type in the dispatch entry, judges the hand-back from the report text it was given (falling back to the transcript if the text looks cut, else printing nothing), advances the plan and prints the next action. Only this hook and `next` write the plan; the SubagentStop hook only logs. Settled state is keyed per run (agent id plus run start), never per agent id, because a resume keeps the id. Refactor the existing hooks where needed (the user's words: "maybe the hooks should be refactored if needed"), for example one shared judge used by both. Agents with no type and reports with no planned step are ignored without being marked settled.

Rules kept: a report marks the one pending agent step of its type (types are unique per workflow); review stops and skill steps are never marked by a hook, only by the model; a loop-back follows the edge's target and lists the pending steps it skips, so the model decides whether to rerun them; a conditional step can be marked skipped, and a skipped step before a human review keeps that review stop current for the human-review gate and the worker question gate. Settle the open question from 347: whether task files may carry a workflow hint (none or a hint; never binding), and update the to-maestro-tasks rule only if a hint is chosen.

This changes plugin scripts, a hook entry, generated libs, the orchestrator template and its rendered copy, so it needs a patch bump of the maestro plugin version, regenerated libs, `! pnpm refresh:runtime` from the user and the parity test. The template text the code replaces is removed (about 1.6 KB net).

## Acceptance criteria

- [ ] Recording a workflow builds the plan from its success path; an unknown workflow name is refused with the list of existing ones, except when no workflows are configured; re-recording the same workflow keeps the plan
- [ ] `next` prints exactly one NEXT / STOP / RUN / WAIT / ASK line for each case in the 347 note's behaviour table, and a loud message when there is no plan
- [ ] The UserPromptSubmit hook delivers the next action with each report: fresh dispatch, SendMessage resume, two parallel agents, and under Code Mode; both report formats are parsed
- [ ] Tests: one agent id reporting twice (a resume) advances twice; both hook orders count one loop-back once; a run settled by the hook leaves no interim or missing record from the stop hook; no hook path marks a manager review or human review step done; a passed manager review survives a hook-driven reset; a skipped step before a human review keeps that stop current
- [ ] Agents with no type and reports with no planned step print nothing and are not marked settled
- [ ] An older runtime without the hook falls back to `next`, and the template says so
- [ ] The task-file workflow field question is decided and recorded; if a hint is chosen, the to-maestro-tasks rule is updated to allow it
- [ ] Plugin version patch-bumped, libs regenerated, the user has run `! pnpm refresh:runtime`, and the parity test passes
- [ ] The turns per hand-back are measured on one real Backend run after the change and compared with the 344 run's 18 turns in the 347 note

## Touched surfaces

- plugins/maestro/scripts/maestro-set-session-workflow.cjs
- plugins/maestro/scripts/maestro-task-status.cjs
- plugins/maestro/scripts/maestro-subagent-log.js
- plugins/maestro/scripts/ (new next-action hook script)
- plugins/maestro/hooks/hooks.json and the install hook manifest
- apps/maestro/src/core/ (new plan.ts and next-action.ts; human-review-gate.ts, worker-question-gate.ts, success-path.ts)
- plugins/maestro/templates/maestro/SKILL.md (STEPS region)
- plugins/maestro/scripts/lib/*.cjs (generated) and the .claude/scripts mirrors
- .claude/skills/maestro/SKILL.md (rendered STEPS, via pnpm refresh:runtime)
- plugins/maestro/skills/to-maestro-tasks/SKILL.md (only if a hint field is chosen)
- plugins/maestro/.claude-plugin/plugin.json (version; this task bumps it)
- parallel OK with the generated-agents sizing task: it writes only a note

## Blocked by

None — can start immediately
