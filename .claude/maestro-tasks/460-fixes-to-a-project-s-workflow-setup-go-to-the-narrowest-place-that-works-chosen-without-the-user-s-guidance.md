# Fixes to a project's workflow setup go to the narrowest place that works, chosen without the user's guidance

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Published skill text, wording and link tests, this repository's developer skills, and a plugin version bump (patch). No script or core code changes. When Maestro proposes a fix after a problem in a run, it must find the best place for it on its own. In the post-mortem of task 456 the fix guidance was read, yet the user still had to ask what each fix would cost in context, whether every session needed it, whether a better place existed, and whether it shipped to other projects: the text lists places but not how to choose.

(1) One shared placement guide, a reference file owned by the maestro-post-mortem skill and read only when a fix is being chosen. It holds: (a) Start from the failure: which agent or session needed to know what, at which step, and did it already have that text? If it did, more text is not the fix. (b) Choose the first place that works, in this order: nothing (a one-off, or already covered); a check that runs by itself or a project command (test, lint rule, script); one hand-off or report template; a skill loaded on demand; a skill always loaded for one agent, or that agent's prompt; a rule limited to a folder; a workflow step or route; a rule or orchestrator text loaded everywhere, only when every agent needs it. Editing an existing line comes before adding one. A workflow change comes earlier only when a step is missing, in the wrong order, or a failure goes to the wrong agent; an added agent step costs a whole agent run each time. (c) One line per proposal: the place, who reads it and when, the added size, this project only or the shipped plugin, and the runner-up and why it lost. A proposal whose line cannot be filled in is not shown. (d) Traps: a template or agent copy edited in the project no longer follows the plugin's version; a plugin agent must be forked before it can be edited; a task worktree sees only committed changes; the project's own files are the default, and a general defect of Maestro is reported, not patched, except in the repository that develops the plugin. The guide names no path of this repository. How to edit each kind of place stays in one file: the guide points to the team meeting's table of change kinds, and adds only commands, tests and lint rules, which that table does not cover.

(2) Who reads it. The post-mortem's fix step, in place of its own list of places. The manager's review of post-mortem items, before it recommends a fix. The team meeting's moderator, before showing the approval table (participants do not read it): when the guide points to another place, the moderator shows the replacement beside the row; if the user takes it, the original id is skipped or left unapproved, and the moderator applies the replacement by hand after the meeting ends. update-workflow and create-workflow, only when the request describes a problem and not a specific change: when the guide points to another place, the skill says so and proposes that place instead of a workflow change; a specific request never opens the guide. Each caller gets a short pointer, no copy of the guide. The manager's core skill file is not touched. The post-mortem skill also gets one short branch: when the user asks to review problems already written in a task file, it skips the digest, reads that section and goes to the fix step.

(3) Past fixes, by a plain search written in the guide, no new script. Before proposing, search the project's task files and the log of deleted tasks for Fix lines, and the epics' post-mortem files (archives included) for items decided as fix or task. The guide says how to read the results: only Fix lines inside a Post-Mortem section count; a line that is exactly 'none' is skipped; 'none needed' or 'none' with a follow-up is a decision, not an applied fix; an epic item decided as fix is a decision, and one decided as task names a ticket: check that the change is there. When a problem comes back after a fix, the proposal moves, strengthens or replaces that fix and never adds a second one beside it. New Fix lines and epic decision notes name the changed file first. The context injected when the skill starts is unchanged, so epic workers get nothing more.

(4) Approval rules are unchanged: a post-mortem or manager review applies only what the user chose, with the manager's existing small-fix exception; a team meeting keeps its automatic rows, which the user can veto. Applying more fixes without asking is out of scope.

Check by replay, on a scratch copy of the repository with the answers removed: the post-mortem section of task 456, the two checks its fixes added to the frontend-to-test hand-off template, the preview line in the frontend report template, the preview recipe and its script, and this task's own file. The copy carries no git history. Give a fresh agent the guide and the four problems of 456 without their Fix lines and without the user's questions, and compare its choices with what the user approved: two checks in the frontend-to-test template, nothing for the partial first test round, and a project command plus one line in the frontend report template. Add two older problems whose approved fix was in another kind of place (for example the run-condition proof of task 399, which went into the test agent's prompt), with their answers removed the same way (for 399: its post-mortem section, the line in the test agent and the matching text in the review checklist skill). Add two requests to update-workflow: one that describes a problem a template line solves, and one specific change.

## Acceptance criteria

- [ ] One guide file holds the starting question, the ordered list of places, the one-line justification, the traps and the past-fix search; the post-mortem's fix step, the manager's post-mortem review, the team meeting, update-workflow and create-workflow each point to it; no second copy of the order exists; wording tests check the pointers and that every link resolves
- [ ] update-workflow and create-workflow open the guide only for a request that describes a problem; for a specific change their steps are as before
- [ ] The team meeting text says how a replacement for a row is shown and applied, so that the original row is not applied as well
- [ ] The post-mortem skill handles a request to review problems already written in a task file, with no session log needed
- [ ] The past-fix search was run as written in this repository; the report gives its output size and shows that it finds the fixes of tasks 399 and 456 and the decided epic items, and that it ends cleanly in a project with none
- [ ] The text injected when the post-mortem skill starts is unchanged, and an epic worker's post-mortem does not read the guide
- [ ] The replay ran on a scratch copy; the report names what was removed, confirms from the agent's log that it read no approved answer, gives its choice for each of the six problems beside the approved one, explains every difference, and gives the result of the two update-workflow requests
- [ ] The report gives the size of the guide and of each pointer, and states that nothing was added to text loaded in every session
- [ ] Approval rules are unchanged: a post-mortem or manager review applies only what the user chose, with the existing small-fix exception, and a team meeting keeps its automatic rows with the user's veto
- [ ] The full verification passes at the landing

## Touched surfaces

- plugins/maestro/skills/maestro-post-mortem/SKILL.md, references/explore-fixes.md, new references/fix-placement.md (owner: this task)
- plugins/maestro/skills/maestro-manager/references/post-mortem-review.md, small-fixes.md (decision note only)
- plugins/maestro/skills/maestro-team-meeting/SKILL.md
- plugins/maestro/skills/update-workflow/SKILL.md, plugins/maestro/skills/create-workflow/SKILL.md
- apps/maestro/test/core: wording and link tests
- .claude/skills/task-queue, .claude/skills/maestro-architecture (post-mortem passages)
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- parallel OK with 457 (shared: version, maestro-architecture and task-queue skills), whichever merges second rebases and sets the higher version

## Blocked by

None — can start immediately

## Post-Mortem

## Post-Mortem

- **Problem:** Replacing the old list of places with a pointer dropped its instructions for editing orchestrator text and for running `/maestro-update`. The code review found it, after three test rounds had passed.
  **Fix:** `.claude/reports/backend.md`: a builder that removes or replaces instructions says where each one now lives, or why it goes.
- **Problem:** The replay report failed the review: a rewrite lost the list of what was removed from the copy, and the pointer sizes and search size were measured wrongly. This cost one more test round.
  **Fix:** none needed. A one-off report, and the review caught the errors.
- **Problem:** The first replay report was handed over as passed although the check of the agents' logs, an acceptance criterion, had not been done. The sandbox blocks reading those logs, so the user had to run the check twice.
  **Fix:** none needed. Task 457 has since added the rule to `.claude/agents/test.md`: every acceptance criterion has a test or a stated reason why it cannot have one.
- **Problem:** Sharpening the guide's "Nothing" entry made it win too often, which cost one more build and test round.
  **Fix:** none needed. The replay was there to catch this, and it did.
