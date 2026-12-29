# Exploration: measure what a landing costs, then recommend a single landing command, a Haiku landing helper, both or neither

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

An exploration that ends in one written report with a recommendation. No change to code, skills, agents, workflows, rules, settings or the plugin, so no version bump.

The question: a landing (from the done report to the recorded merge) uses the main session's context and tokens. Two ideas could make it cheaper, and the user decides on each from numbers:
- A single landing command: a script that runs the fixed steps in order and stops at each approval, at a red suite and at a conflict. No Claude call for the steps it runs.
- A Haiku landing helper: a subagent on the Haiku model that does the landing steps and hands back to the main session at each approval and problem. It still uses Claude, on a cheaper model. Task 420 left it out until a landing after 420 had been measured.

Part 1, measure. Use the session transcripts of recent landings: 424 and 427, and any other landing made after 420 whose transcript still exists. For each, and separately for the worker session and the manager session: context size at the start of the landing and at the merge question, number of requests between them, tokens by type (input, cache read, cache creation, output), scripts written by the session, and the steps that cost the most. The method is in the done report of 420 (notes folder) and uses the repository's context report command. Compare with 418: about 92,000 tokens of context at the start of the landing and about 131,000 at the merge question. 418 was landed by a sandboxed session on the host; 424 and 427 are Docker workers merged by the host. Say what that difference makes comparable and what not, and never present the change since 418 as an effect of 420 alone.

Part 2, sort the steps. List every step of the landing as it is today, from the landing skill and the manager's merge references, and mark each: fixed (a script can do it), needs judgment (a conflict, a red suite, a commit message, an unexpected file), or belongs to the user (approvals, host commands). Say which steps existing commands already cover.

Part 3, estimate each option against today: the command alone, the helper alone, both, neither. Count the helper's own start (its instructions and the context handed to it), what comes back to the main session, and the cost of building and maintaining each. Give a range and the assumptions, with prices for the models in use taken from the current official price page and its date. Mark each number as measured or estimated.

Part 4, check safety for each option: the user's commit and merge approvals stay exactly as they are, recorded for the exact commit; neither option can approve, skip or answer for the user; a red suite, a conflict or an unexpected file goes back to the main session; the approval guard is not loosened. An option that needs a guard change says so and counts it as a cost.

The report ends with build or don't build for each idea and the number that decides it. Do not write follow-up tasks: the user decides first.

428, a Docker landing too, has no worker transcript left. Its manager measured it before the cleanup (token-saving EPIC-decisions.md, 428 entry): worker main session 60,307 tokens at the scribe's reply, 93,630 at the end, 13 requests; 424 by the same method: 95,773, 136,304, 28 requests. No token counts by type. Use these figures as reported, with that note.

Transcripts: the worker sessions' records are in the user's home cache folder and access to them was refused to a manager session before. If the session running this task cannot read them, stop and ask the user for access or for the output of the context report command; never look for another way to read them. Quote no transcript content beyond what a finding needs. 424's session and worktree are kept on purpose for the user's own metrics: read only, clean up nothing.

## Acceptance criteria

- [ ] One report in the task notes folder answers, for each idea, build or don't build, with the number that decides it, on its first lines
- [ ] The report gives the measured figures for at least the landings of 424 and 427, worker and manager sessions apart, each with its transcript and the command used; a figure that could not be measured is listed as missing with the reason
- [ ] The comparison with 418 states the difference between a host landing and a Docker landing and claims no effect it cannot show
- [ ] Every landing step is listed and marked fixed, needs judgment or belongs to the user, with the existing command that covers it when there is one
- [ ] The four options (command, helper, both, neither) are compared on tokens, cost, user steps, build and maintenance effort, each number marked measured or estimated, with the helper's own start-up cost included
- [ ] The safety check is written for each option, and names any guard change it would need
- [ ] Nothing but the report and the task's own bookkeeping is changed, and nothing of task 424 is cleaned up

## Touched surfaces

- .claude/maestro-tasks/notes/ (one new report)
- Read only: the landing skill and its references, the manager skill's merge references, session transcripts
- No version file, no generated file

## Blocked by

- `427-a-script-that-only-writes-a-file-is-not-refused-as-a-commit-by-the-landing-gate.md`
