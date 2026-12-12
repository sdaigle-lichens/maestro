## Goal
Post-mortems recorded per epic without asking; manager reviews unreviewed items on request.

## Deviations
None from the ticket. Patch bump (no new published skill/hook).

## Decisions
- Store is post-mortem.json beside state.json (separate lock-free of state.json); items carry source, date, description, evidence, topic, priority, status.
- Commands: post-mortem-add, post-mortem-review (unreviewed only, grouped/counted, priority-sorted), post-mortem-decide (all-or-nothing).
- Non-epic tasks keep the old post-mortem question.

## Touches
epics.ts, plugin-entries/maestro-epic.ts, orchestrator template Step 5 + rendered skill, maestro-manager and maestro-post-mortem skills, plugin.json, new test post-mortem-items-252.

## Sibling impact
maestro-manager skill is shared with other tasks of this epic; task 280 (herdr tab close) untouched.

## Questions
None.
