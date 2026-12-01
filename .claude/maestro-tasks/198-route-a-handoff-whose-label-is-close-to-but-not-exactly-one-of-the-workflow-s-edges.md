# Route a HANDOFF whose label is close to, but not exactly, one of the workflow's edges

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In task 197 (Backend workflow) the test agent ended with `HANDOFF: FAIL: backend code`. The workflow's edge from test back to backend has a longer label (in this repo's `.claude/maestro.json` it is `FAIL: backend code (a test exposes a defect)`; the reviewer's edge in the same workflow starts with the same stem, `FAIL: backend code (style, ...)`). The route check matches labels exactly (case-insensitive), so it reported that the workflow had no route for the label, and the user had to pick the next step by hand. This can happen on any agent and any workflow whenever an agent shortens or paraphrases a label.

First establish why the agent wrote that label (assumed, unverified: it was not shown the exact labels of its own workflow, or it reused a label it saw elsewhere, e.g. in another workflow, its agent file or a handoff template). Then make routing tolerant of near-miss labels, bounded so it never guesses between two real options:

- When the agent's label matches no edge exactly, deduce the edge only when exactly one outgoing edge of that agent in the active workflow fits: same verdict (FAIL vs SUCCESS) and the label is a clear match for that one edge (for example a prefix of it, or naming that edge's receiver). Then follow that edge and say so in the hand-off issues (the label written and the edge chosen), so the drift stays visible.
- When two or more edges fit, or none does, keep today's behaviour: report it and ask the user, listing the edges that could apply.
- Also fix the cause found in the first step so agents are told the exact labels of the edges they can take in the workflow they are running.

The matching rule must be the same in the app's code and in the plugin runtime that reports hand-off issues (regenerated plugin libs and their tracked mirrors), with tests for: exact match, a unique near-miss followed and reported, an ambiguous near-miss asked, SUCCESS vs FAIL never crossed, and the 197 case. Includes a plugin patch version bump and updates to the concept-skill notes on the hand-off contract. It changes how every workflow routes, so other epics' managers get a note before merge.

## Acceptance criteria

- [ ] The task's notes state why the test agent wrote `FAIL: backend code` in the 197 run, and what changed so agents see their workflow's exact labels.
- [ ] A label matching exactly one edge exactly is routed as today.
- [ ] A near-miss label that fits exactly one outgoing edge of the agent (same verdict) is routed to that edge without the user, and the hand-off issues name the label written and the edge chosen.
- [ ] A near-miss that fits two or more edges, or none, is not guessed: the user is asked, with the candidate edges listed.
- [ ] A FAIL label is never routed to a SUCCESS edge, nor the reverse.
- [ ] The 197 case (`FAIL: backend code` from the test agent in the Backend workflow) routes back to backend with no manual step.
- [ ] The app and plugin runtime agree on the rule; parity test passes; full suite green on the final commit; plugin.json patch-bumped.
- [ ] The hand-off concept-skill notes describe the tolerant matching and its limits.

## Touched surfaces

- apps/maestro/src/core/handoff-check.ts, handoff-label.ts and the routing they feed
- apps/maestro/src/core/plugin-entries/*.ts and generated plugins/maestro/scripts/lib/*.cjs with their .claude/scripts mirrors
- the orchestrator template (route-matching wording) and the rendered orchestrator
- whatever tells agents their workflow's labels (SubagentStart injection, agent files or handoff templates), per the cause found
- plugins/maestro/.claude-plugin/plugin.json (version)
- .claude/skills/maestro-architecture/sub-concepts/handoff-contract.md
- Shares plugin.json, generated libs and the orchestrator template with containerized-workers' 188 and multi-epic-coordination's 193: whoever merges later rebases, rebuilds with pnpm refresh:runtime and takes the next patch

## Notes

### Why the test agent wrote `FAIL: backend code` (197 run)

Established from the config, the injection code and the 197 report; the 197 agent transcript itself was not available, so the last link is an inference.

- The Backend workflow's `test -> backend` edge is `FAIL: backend code (a test exposes a defect)` (`.claude/maestro.json`). The SubagentStart injection (`maestro-inject-agent-context.js`) did list it, as `- HANDOFF: FAIL: backend code (a test exposes a defect) - when that condition applies (routes to backend)`, so the label was shown.
- Nothing told the agent to copy it whole. `.claude/agents/test.md` demands a verbatim label only for the `test -> refactor` edge, and the injection said only "the exact condition label" in general terms. The parenthetical reads like an explanation, and `FAIL: backend code` is also the stem of the reviewer's edge `FAIL: backend code (style, data layer, ...)`, a similar label the same agent family sees. The agent dropped the parenthetical.
- Not the cause: no handoff seed, `.claude/handoffs/test/*.md` or agent file contains the short label; `FAIL: a simple backend code fix found while testing` belongs to another workflow.

What changed: the injected routing block now ends its label list with "Copy the label after HANDOFF: exactly as listed above, in full, including any text in parentheses; never shorten, reword or reuse a label from another workflow, agent file or template." Routing is also tolerant of a unique near-miss (`handoff-route.ts`), so a label that still drifts follows its one matching edge and is reported as `routed <written> -> <edge>`.

## Blocked by

- `191-a-docker-worker-can-t-move-main-can-t-act-on-stale-task-records-and-its-approvals-count-only-its-own-commits-after-a-rebase.md`
