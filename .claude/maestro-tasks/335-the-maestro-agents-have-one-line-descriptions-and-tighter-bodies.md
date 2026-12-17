# The maestro agents have one-line descriptions and tighter bodies

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Shrink the maestro plugin's agents (plugins/maestro/agents/*.md): descriptions become one or two sentences, and an agent only a skill or the orchestrator spawns gets a one-line description naming its caller; bodies lose repetition and explanation that changes no decision, keeping every rule the agent follows. Projects can fork these agents (maestro-update flags a fork whose template changed), so cut bodies deliberately, not by rewording for its own sake. Contracts between an agent and the skill that drives it (plan-reviewer and to-maestro-tasks' plan-review reference; scribe and test and their HANDOFF labels) stay consistent. Plugin markdown, updates to tests that pin agent wording, plugin version bump (patch).

## Acceptance criteria

- [ ] The report has a before/after character size table of each agent's description and body, sorted by before size
- [ ] The report lists every trigger phrase dropped from a description and every instruction removed from a body, with where it still lives or why it is safe to drop
- [ ] Each agent's contract with its calling skill (headings, formats, labels, ending rules) still matches that skill's text after rebasing on 278
- [ ] Tests pinning agent wording pass; any changed assertion is listed with the rule it guards
- [ ] plugins/maestro/.claude-plugin/plugin.json version is bumped (patch)

## Touched surfaces

- plugins/maestro/agents/*.md
- Tests pinning agent wording: agent-descriptions, scribe-ending-rule-239, plan-reviewer-157, reviewer-blocked-223, final-stop-203, merge-trust-288, help-surface, report-defaults
- Contract with 278 (plan-review.md): merge order 278 then this task, this task re-checks
- plugins/maestro/.claude-plugin/plugin.json (version, shared)

## Blocked by

None — can start immediately
