# The manager answers a blocked verdict that a worker sends as a report

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Task 225 (epic agent-hand-offs) changes the orchestrator so that a worker whose task's epic has a manager sends a `blocked` verdict (an agent stopped on a setup or environment problem it cannot fix: a port in use, a service that will not start, missing credentials) to the manager as an ordinary inbox report, instead of telling the user; only a covered containerized worker still sends it as a `question` (qNNN). The maestro-manager skill covers a `blocked` verdict only in its question section. Its report loop says a report without a commit, what was run and the full-verification line is not acknowledged as done and the manager asks the worker for them, which is the wrong answer for a blocked report: the worker has no commit or results to give and is waiting.

Add a rule to the maestro-manager skill for a blocked report, following the existing question-section answer: the manager reads the report (never code), says whether the block can be resolved by a rerun or a step on the host, or hands the user the exact step; it recognises the report by its content (it names a blocked agent, what it needs and why, and carries no commit or verification line; there is no prefix like the approval request's, and adding one is out of scope); it acknowledges the report only once it has answered the worker or handed the user the step, never earlier, so the epic does not look clear while the worker waits; it tells the worker by name (a host worker by SendMessage, a containerized one by its pane with the `[manager message]` marker) what to do next, and once the user confirms a host step, that the worker may resume the agent. As 225's orchestrator text tells the worker, the manager resolves an environment problem it can fix without doing task work (for example the worktree dependency install the epic's decisions let it run), or hands the user the exact step; it never does the task's own work and never treats the report as approval of anything. When it hands the user a step to run with `!`, the skill's existing rule for recording its own post-mortem entries applies (point to that rule, do not restate it). The loop's done-report rule is worded so that it does not apply to a blocked report. This is a change to a published skill only: no runtime code; it bumps the plugin's patch version. Check the exact wording 225 lands with (the report file the orchestrator writes) before writing the rule, and match it.

## Acceptance criteria

- [ ] The maestro-manager skill has a rule for a `blocked` verdict sent as a report: rerun, host step or the exact step for the user; acknowledged as a blocked report; the worker told what to do and when it may resume
- [ ] The loop's done-report rule (commit, what was run, full-verification line) says it does not apply to a blocked report, so the manager never asks a blocked worker for a commit or results
- [ ] The rule matches what the orchestrator, as merged by 225, tells a blocked worker to write and wait for
- [ ] The question-section rule for a covered containerized worker is unchanged
- [ ] The plugin's patch version is bumped; existing tests that read the manager skill's text still pass; full verification green at the landing

## Touched surfaces

- plugins/maestro/skills/maestro-manager/SKILL.md
- plugins/maestro/.claude-plugin/plugin.json (version only; .claude/maestro.json runtimeVersion is an install stamp, never edited by hand)
- parallel OK with 300 and 234 (both bump plugin.json; 300 also touches maestro-architecture): whoever merges second rebases and takes the next patch
- agent-hand-offs 303 bumps plugin.json too: whoever merges second rebases
- ready task 235 (no epic) also edits plugins/maestro/skills/maestro-manager/SKILL.md: whoever merges second rebases
- no .claude/ mirror of the manager skill exists, so pnpm refresh:runtime changes nothing for it

## Blocked by

- `225-the-orchestrator-dispatches-the-test-agent-in-narrow-batches-and-treats-a-stop-without-a-handoff-line-as-missing-not-done.md`
