# A blocked stop of a worker that has an epic manager goes to the manager first, and the backend agent knows to check the built scripts as well as the TypeScript

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Two small guidance changes from the task 221 post-mortem. (1) In the published orchestrator template, the rule for a blocked stop (an agent hit a setup or environment problem only someone outside the agent can fix) says today: stop, tell the user, resume the agent after they confirm. For a session whose task belongs to an epic with a manager, the orchestrator first sends the manager a report that names the blocked agent, what it needs and why, and waits; the manager fixes it itself when it can (for example by writing a file the worker's guard refuses) or relays it to the user. A session with no epic manager keeps asking the user as today. No workflow edge and no new mechanism: this is template text, rendered into the orchestrator's steps. (2) In the project's own developer concept skill that covers the plugin's generated libs versus its hand-written scripts, add one rule for the backend agent: before concluding that a subcommand or option does not exist, search the built or hand-written scripts under the plugin as well as the TypeScript entries, because a subcommand can be defined in a hand-written script that a search of the entries misses (in task 221 the backend wrote the wrong subcommand name in the manager skill for this reason). First check which concept skills the backend instance loads in the project's configuration and put the rule where the backend actually receives it. Do not add a payload-timing rule: the SubagentStart hook already injects the payload requirement on every pass. Touches the orchestrator template and its rendered steps (plugin, patch version bump, refresh of the mirrors, parity test), tests that pin the blocked-rule text if any, and one developer concept skill (not published).

## Acceptance criteria

- [ ] The orchestrator template's blocked rule tells a session whose task is in an epic with a manager to report to the manager first, naming the agent, what it needs and why, and to stop until the manager answers; a session with no manager keeps the current rule
- [ ] The rendered orchestrator steps in this repo carry the new text after the refresh, and the parity test passes
- [ ] The developer concept skill that the backend agent loads carries the rule to check the hand-written and built scripts before claiming a subcommand does not exist, and the task notes name which skill and why that one reaches the backend
- [ ] No payload-timing rule is added anywhere
- [ ] The plugin version gets a patch bump, the mirrors are current and the full verification is green

## Touched surfaces

- plugins/maestro/templates/maestro/SKILL.md or the template source it is rendered from, and the rendered .claude/skills/maestro/SKILL.md steps region
- apps/maestro/.claude/skills/plugin-libs-parity or the skill the backend loads (developer docs, not published)
- plugins/maestro/.claude-plugin/plugin.json (version, patch bump, shared)
- plugins/maestro/scripts/lib/*.cjs (generated) and the .claude/scripts mirrors (shared)
- tests that pin the orchestrator guidance text, if any
- Overlap with task 225 on the orchestrator template, the rendered steps and the plugin version: parallel OK, merge order 225 then this one, this one rebases and takes the next patch version; overlap with 217, 218, 222, 224 and the guard task on the plugin version and generated libs: parallel OK, whoever merges second rebases

## Blocked by

None — can start immediately
