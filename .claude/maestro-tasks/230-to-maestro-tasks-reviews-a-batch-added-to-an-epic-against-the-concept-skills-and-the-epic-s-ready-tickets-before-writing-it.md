# to-maestro-tasks reviews a batch added to an epic against the concept skills and the epic's ready tickets before writing it

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A manager's ticket review (2026-12-04) of a batch written for the containerized-workers epic found four kinds of problem that the planning run had not caught: a ticket asked for behaviour the orchestrator template already had (a missing HANDOFF line was already handled); two tickets contradicted documented rules (one copied queue records into a worktree although the queue always resolves to the main checkout; one had the epic manager do task work although a manager never implements a task); two ready tickets edited the same paragraph of the same file and should have been one task, which the parallel-safety check missed because it compares touched files, not ideas; and one ticket's acceptance criteria could not be verified by any worker the project can run (a Linux-only check from a macOS host). A cold read by a separate reviewer caught them. Change the published to-maestro-tasks skill and its plan-review reference so that: (1) the independent plan review with the plan-reviewer agent also runs automatically when a batch of tasks is added to an epic that already has ready or running tasks (today it is automatic only for a plan of several epics, opt-in for one large or deferred epic, and an ordinary run outside an epic still gets no review and no prompt; keep that last rule); in that case the reviewer is also given the epic's other ready and running task files to read, by path; (2) the plan-reviewer agent's 'What to check' list gains four items: already covered (the draft asks for behaviour the project's runtime, templates, hooks or its own skills already provide; name where), against a documented rule (the draft contradicts a rule or a deliberate decision in the project's concept skills, agent or skill instructions, or earlier task files; name the rule and its source), overlapping idea with a sibling (a ready or running ticket of the same epic changes the same behaviour or the same passage, even when the touched files listed differ; propose merge or order), and unverifiable criterion (an acceptance criterion the worker that will run the task cannot check in its environment, for example a different OS or a service the worker has no access to; propose a precondition or a host check in the done report); (3) the to-maestro-tasks Step 3 quiz names the same four checks in one short line for the planner's own pass, so a run without the reviewer still asks them. All wording must work in any project: name the kinds of source to consult (the project's concept skills under .claude/skills, its task files, its docs, the runtime's templates), never this repository's skill names or task numbers. Before writing, check what the plan-review reference and the reviewer agent already say and extend them rather than adding a parallel section; and check task 224's new 'already covered' wording in the post-mortem skill so the two read alike. Includes the skill, reference and agent text, a plugin patch version bump, the refresh of this repo's tracked copies and the parity test, and any test that pins the edited text.

## Acceptance criteria

- [ ] The plan-review reference makes the review automatic for a batch added to an epic that already has ready or running tasks, gives the reviewer those tasks' file paths, and keeps an ordinary run outside an epic without a review or a prompt
- [ ] The plan-reviewer agent's checklist has the four new items (already covered, against a documented rule, overlapping idea with a sibling, unverifiable criterion), each asking the reviewer to name its source or evidence
- [ ] The to-maestro-tasks Step 3 quiz lists the same four checks in one short line for the planner's own pass
- [ ] No text names this repository's own skills, files or task numbers; the wording reads correctly in a project with no concept skills
- [ ] The 'already covered' wording matches task 224's in the post-mortem skill if 224 has landed, or the task notes say it has not
- [ ] The plugin version gets a patch bump, the refresh of the tracked copies is current, the parity test passes and the full suite is green

## Touched surfaces

- plugins/maestro/skills/to-maestro-tasks/SKILL.md (Step 3 quiz)
- plugins/maestro/skills/to-maestro-tasks/references/plan-review.md (when review runs, reviewer inputs)
- plugins/maestro/agents/plan-reviewer.md (What to check)
- plugins/maestro/.claude-plugin/plugin.json (version, patch bump, shared)
- the .claude/scripts mirrors and rendered copies refreshed by pnpm refresh:runtime (shared, only if anything they cover changes)
- tests that pin the edited skill or agent text, if any
- Overlap with task 224 on the shared 'already covered' wording (different files): parallel OK, merge order 224 then this task when both run; overlap with 217, 218, 222, 225 and 228 on the plugin version: parallel OK, whoever merges second rebases and takes the next patch version

## Blocked by

None — can start immediately
