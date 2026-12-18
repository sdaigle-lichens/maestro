# The Backend workflow runs a cold review of guard, approval and hook changes before tests are written

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Add a cold review step to the project's Backend workflow, after the manager review and before the test step, taken only when the diff touches guard, approval-relay or hook code (the approval guard, the REPL code check, the channel-write guard, manager approval, worker delivery, the worker question gate, the epic approval commands, the human-review gate and any plugin gate script). Whether the diff qualifies is decided by a project-only script, `scripts/guard-diff-check.mjs` (outside the plugin and the `.claude/scripts` mirrors), matching the diff range against a plain file list, `.claude/skills/guard-design/guarded-files.txt`, and printing which edge to take; never by the builder's choice of label and never by orchestrator prose. The orchestrator runs it after the manager review's on-track verdict, and the edge labels name the command. The guard-design skill says that a task changing a guard updates the list (in a sandboxed session, writing under `.claude/skills/` needs the user's hand). Other diffs keep today's path. The step runs on the first pass through the manager review; after its own FAIL, the builder's fix goes straight back to the cold review on a direct edge, without a new manager review round, at most two cold rounds in all; findings left after that go to the regular reviewer. The cold reviewer is a renamed project fork `reviewer-cold` of the plugin's `reviewer` agent (the sizing's option A, `.claude/maestro-tasks/notes/345-sizing.md`), created through the fork path so it has a provenance record in `agent-forks.json` and syncs with its template, and placed as an instance named exactly `reviewer-cold` (the orchestrator dispatches by instance name). It loads the review checklist skill and references guard-design and workers-and-landing. It is never a resume of the regular reviewer: the forward edge from the manager review spawns it cold, and backend's fix of a cold FAIL may resume the earlier `reviewer-cold` run (its context only ever held its own lane and findings). Its hand-offs are project templates distinct from the existing builder-to-reviewer one: `.claude/handoffs/backend/reviewer-cold.md` carries only the task file path, the manager's direction brief path, the plan-review notes path and the diff range, and `.claude/handoffs/reviewer-cold/backend.md` carries its findings; without them the runtime drops the route's payload silently. Its lane (`.claude/channels/reviewer-cold/backend.1.md`) never holds the builder's payload or notes. Blocking findings route back to the backend step; a pass continues to the test step; the existing test and reviewer steps keep their hand-offs and skills. Plugin change: today the channel write guard confines only agents named `reviewer` and `refactor` (`CHANNEL_ONLY_AGENTS` in `channel-write-guard.ts`), so `reviewer-cold` could write code; make the guard, and the core-agent set in `maestro-workflow-drift.cjs`, recognise a fork by its template's name (from its fork record, as `agent-sync.ts` `templateNameOf` does), so a renamed fork of `reviewer` is channel-only. A fork with no record is judged by its own name (fail closed per guard-design: an unknown agent is not trusted as a reviewer, and a project agent file is session-writable, so the record, not the frontmatter, decides). Includes the fork, the workflow config change, the two hand-off templates, the instance's skill lists, the diff-check script and its file list, a re-render of the orchestrator, the guard change with tests, and one plugin patch bump. Precondition: the team meeting's template and skill changes are committed on main (commit eb7eaef8).

## Acceptance criteria

- [ ] For a diff touching no guard, approval or hook code, the Backend workflow's path is unchanged
- [ ] For a diff touching such code, the step always runs: the script check decides, never the builder's label
- [ ] The orchestrator's handoff table routes manager review to the cold review step for such a diff, a pass to the test step, a FAIL back to backend, and backend's fix of a cold FAIL straight back to the cold review without a manager review round, with at most two cold rounds
- [ ] The cold review's hand-off template is a separate file asking for only the task file, the direction brief, the plan-review notes and the diff range; its lane never holds builder content, and the step is never a resume of the regular reviewer
- [ ] `reviewer-cold` is a fork of `reviewer` with a provenance record, its instance is named `reviewer-cold`, and the config validator reports no duplicate agent type
- [ ] The channel write guard denies `reviewer-cold` any write outside its channel files (a test), and a project agent with no fork record is not treated as channel-only by name alone
- [ ] The cold review step loads the review checklist skill and references guard-design and workers-and-landing; the existing reviewer step keeps its own hand-offs and skills
- [ ] The parity test passes after `pnpm refresh:runtime` and the orchestrator re-render; plugin.json gets one patch bump

## Touched surfaces

- .claude/maestro.json (Backend workflow, workflow_instances, handoffs sync)
- .claude/handoffs/ (new cold-review template)
- .claude/skills/guard-design (guarded-files.txt beside it, and the line saying guard changes update it); scripts/guard-diff-check.mjs
- rendered orchestrator skill (HANDOFFS, STEPS)
- .claude/agents/reviewer-cold.md and .claude/agent-forks.json (the fork)
- .claude/handoffs/backend/reviewer-cold.md, .claude/handoffs/reviewer-cold/backend.md
- apps/maestro/src/core/channel-write-guard.ts, plugins/maestro/scripts/maestro-workflow-drift.cjs, plugins/maestro/.claude-plugin/plugin.json (patch bump), libs and .claude/scripts mirrors
- merge order 342 then this task; this task rebases (shared libs, mirrors, plugin.json)

## Blocked by

- `345-a-sizing-says-whether-a-workflow-can-place-one-agent-in-several-steps-what-it-costs-and-whether-it-makes-the-routing-simpler-or-lighter-on-context.md`
- `342-the-relay-from-338-has-no-known-gaps-left-no-duplicate-question-filings-one-pane-check-an-empty-report-is-refused-and-its-review-findings-are-closed.md`
