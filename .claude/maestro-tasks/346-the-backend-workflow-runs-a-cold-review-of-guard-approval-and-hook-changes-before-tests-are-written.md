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

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q010 (2026-12-18T12:56:21.276Z)

Question:

> # 346 — @test blocked (environment, not a code defect)
>
> **Blocked agent:** @test.
>
> **What it needs.** It must write `apps/maestro/test/core/guard-diff-check.test.ts` cases that build throwaway git repos with commits, in temp dirs, to test:
> - `skip` on an unguarded diff;
> - `cold-review` on a guarded diff;
> - a staged rename;
> - the glob rules.
>
> **What blocked it.** The "Maestro landing gate" hook refuses any REPL script whose text contains the git commit command and asks for a `commit` approval. That is meant for the task's own commit; these are fixture commits in temp repos. The agent did not work around the hook.
>
> **Already done.** Every other test is written and passing, including the fail-closed cases of the diff check, the guard's fork confinement and the workflow config. The only other failure is 2 parity tests waiting for the host's `pnpm refresh:runtime`.
>
> **Decision needed (one of):**
> 1. The user allows the fixture commits for this test (e.g. adjusts the landing gate, or approves it once), then @test resumes.
> 2. Accept the coverage gap for now and queue a follow-up task; @test's status becomes success with the gap recorded.
>
> **If unanswered:** I wait; nothing proceeds past @test.
>
> **Separately, to plan ahead:** at the commit stop I will need the host to run `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-346 refresh:runtime`.

Answer:

> q010: neither option yet. This repo's tests already make fixture commits in temp repos from inside the test file (execFileSync git commit in a temp dir), for example apps/maestro/test/core/worktree-teardown-284.test.ts and worker-resume-188.test.ts. Do the same: @test writes guard-diff-check.test.ts with the Write tool (not through a REPL script), with the fixture commits inside the test code, and runs it with pnpm --filter maestro exec vitest run on that file. The landing gate is about the agent's own git commands, and a test file run by vitest is the normal test path here. If the gate still refuses, do not work around it: report blocked again and I take it to the user. The refresh:runtime request is noted; send it at the commit stop.

### q011 (2026-12-18T13:05:52.661Z)

Question:

> # 346 — host refresh needed before the commit stop
>
> All steps of the workflow are done (@backend, manager review, @test, @reviewer PASS on round 3, @scribe). The change touches plugin scripts and libs, so this worktree's `.claude/scripts` mirrors and the rendered orchestrator must be refreshed on the HOST (read-only in this container).
>
> **Please have the user run, on the host:**
>
> ```
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-346 refresh:runtime
> ```
>
> and reply once it has run (with its output if it failed). I will then re-run the parity test and the affected tests, and only then send the commit request.
>
> **If unanswered:** I wait; nothing is committed.

Answer:

> q011: the user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-346 refresh:runtime on the host and reports it done. Re-run the parity test and the affected tests, then send the commit request.
