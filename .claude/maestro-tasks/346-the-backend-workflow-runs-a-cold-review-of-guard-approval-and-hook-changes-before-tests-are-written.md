# The Backend workflow runs a cold review of guard, approval and hook changes before tests are written

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Add a cold review step to the project's Backend workflow, after the manager review and before the test step, taken only when the diff touches guard, approval-relay or hook code (the approval guard, the REPL code check, the channel-write guard, manager approval, worker delivery, the worker question gate, the epic approval commands, the human-review gate and any plugin gate script). Whether the diff qualifies is decided by a script matching the diff against a file list kept beside the guard-design skill, never by the builder's choice of label and never by orchestrator prose; the script's location follows the choice recorded in the sizing task (default: a project-only script outside the plugin mirrors); other diffs keep today's path. The step runs on the first pass through the manager review; after its own FAIL, the builder's fix goes straight back to the cold review on a direct edge, without a new manager review round, at most two cold rounds in all; findings left after that go to the regular reviewer. The cold reviewer is the project's reviewer agent placed a second time in the same workflow, as a separate instance (best case, per the sizing task's recorded choice); it loads the review checklist skill and references guard-design and workers-and-landing. It always starts fresh, never as a resume of an earlier reviewer, and its hand-off is a template distinct from the existing builder-to-reviewer one, carrying only the task file path, the manager's direction brief path, the plan-review notes path and the diff range; its lane never holds the builder's payload or notes. Blocking findings route back to the backend step; a pass continues to the test step; the existing test and reviewer steps keep their hand-offs and skills. If the user's choice on the sizing is that one agent cannot be placed twice, the same step uses a dedicated read-only project agent (read tools, shell for git diff and log, Write confined to its channel file by adding it to the channel write guard's channel-only agents) instead; everything else stays the same. Includes the workflow config change, the new hand-off template, the instance's skill lists, the diff-check script and its file list, a re-render of the orchestrator, any runtime change the chosen sizing option needs, and a plugin version bump if the plugin changes. Precondition: the team meeting's template and skill changes are committed on main (commit eb7eaef8).

## Acceptance criteria

- [ ] For a diff touching no guard, approval or hook code, the Backend workflow's path is unchanged
- [ ] For a diff touching such code, the step always runs: the script check decides, never the builder's label
- [ ] The orchestrator's handoff table routes manager review to the cold review step for such a diff, a pass to the test step, a FAIL back to backend, and backend's fix of a cold FAIL straight back to the cold review without a manager review round, with at most two cold rounds
- [ ] The cold review's hand-off template is a separate file asking for only the task file, the direction brief, the plan-review notes and the diff range; its lane never holds builder content, and the step is never a resume
- [ ] The cold review step loads the review checklist skill and references guard-design and workers-and-landing; the existing reviewer step keeps its own hand-offs and skills
- [ ] The parity test passes after the orchestrator re-render; if the plugin changes, plugin.json gets one patch bump

## Touched surfaces

- .claude/maestro.json (Backend workflow, workflow_instances, handoffs sync)
- .claude/handoffs/ (new cold-review template)
- .claude/skills/guard-design (the diff-check file list beside it); the diff-check script, at the location the sizing task records (not .claude/scripts)
- rendered orchestrator skill (HANDOFFS, STEPS)
- .claude/agents/<cold reviewer>.md (fallback only)
- runtime files named by the chosen sizing option, and the channel write guard (fallback); plugins/maestro/.claude-plugin/plugin.json if the plugin changes (this task bumps), libs and .claude/scripts mirrors
- merge order 342 then this task; this task rebases (shared libs, mirrors, plugin.json)

## Blocked by

- `345-a-sizing-says-whether-a-workflow-can-place-one-agent-in-several-steps-what-it-costs-and-whether-it-makes-the-routing-simpler-or-lighter-on-context.md`
- `342-the-relay-from-338-has-no-known-gaps-left-no-duplicate-question-filings-one-pane-check-an-empty-report-is-refused-and-its-review-findings-are-closed.md`
