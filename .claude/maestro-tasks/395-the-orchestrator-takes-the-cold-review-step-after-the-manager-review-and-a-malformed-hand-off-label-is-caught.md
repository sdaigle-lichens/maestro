# The orchestrator takes the cold-review step after the manager review, and a malformed hand-off label is caught

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In 387 and 388 the orchestrator missed the conditional route 'on-track, and guard-diff-check prints cold-review' at the manager review and went straight to the test step; the cold review ran only on a later loop-back (p100, p105). The next-action code already prints a RUN line for that condition once the previous step is done, but it appeared only at the round-3 loop-back; the worker blamed a 2,000-character cut of the printed routes, which is unverified. First reproduce the sequence (builder, then manager review done) in a test and find why the RUN line did not reach the orchestrator, then fix that. Add route text to what the orchestrator reads only if the reproduction shows the cut is the cause, and then only the current step's routes. Separately, in 388 the test step ended with 'HANDOFF: reviewer/test.3.md', a channel path, not a label, and the run stopped for a manager question (p103, p107), although the hand-back gate (275) refuses a label the step has no route for. Find why the gate let it through and fix that path. Plugin code and hook text, tests; generated libs rebuilt, mirrors refreshed, STEPS re-rendered if the template changes, plugin.json patch bump by whoever merges.

## Acceptance criteria

- [ ] A test reproduces the 387/388 sequence and shows the cold-review RUN line is not given to the orchestrator before the fix and is given after
- [ ] Route text added to orchestrator turns, if any, is only the current step's routes, and the report gives its size
- [ ] A test shows 'HANDOFF: reviewer/test.3.md' was let through before the fix and is refused by the hand-back gate after, with the valid labels
- [ ] The report names why the gate missed it

## Touched surfaces

- apps/maestro/src/core/next-action.ts, plan.ts (guarded files: cold review), handback-gate.ts, handoff-label.ts, handoff-check.ts
- plugins/maestro/templates/maestro/SKILL.md and the rendered STEPS only if wording changes
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- parallel OK, merge order A then C, C rebases; merges before 351

## Blocked by

None — can start immediately
