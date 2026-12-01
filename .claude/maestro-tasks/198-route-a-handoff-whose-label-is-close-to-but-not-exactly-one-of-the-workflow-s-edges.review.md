# Review 198 — manager direction brief

## Goal
Make HANDOFF routing tolerant of near-miss labels without ever guessing between two edges, and tell agents the exact labels of their workflow.

## Deviations
- The cause of the 197 label is an inference: the injection listed `FAIL: backend code (a test exposes a defect)` but never said to copy it whole, and `FAIL: backend code` is also the stem of the reviewer's edge. The 197 transcript was not available.
- The edit of the task file's notes in the main checkout was denied; the `## Notes` section is in the worktree copy of the task file and reaches main when the branch merges.

## Decisions
- One pure rule, `resolveHandoffRoute` (exact, near, ambiguous, none), in a new `core/handoff-route.ts`. Exact match first; a near-miss needs a same-verdict edge whose text starts with the written label or whose receiver the label names; exactly one fit is followed and reported as a new non-blocking `near_miss` issue; two or more or none stays `unrouted` with the candidates listed. FAIL and non-FAIL never cross; `success` is never a target.
- The payload check and the resume target judge against the resolved edge.
- The SubagentStart routing block now says to copy the label whole, parentheses included.

## Touches
`core/handoff-route.ts` (new), `handoff-check.ts`, `resume-delivery.ts`, `types.ts`, `plugin-entries/maestro-session.ts`, generated `maestro-session.cjs`; plugin scripts `maestro-inject-agent-context.js`, `maestro-subagent-log.js`, `maestro-resume-target.cjs`, `maestro-task-status.cjs`; orchestrator template; `plugin.json` (0.15.34 to 0.15.35); `handoff-contract.md`; test `handoff-route-198.test.ts`.

## Sibling impact
Routing changes for every workflow. `plugin.json`, the generated libs and the orchestrator template are shared with tasks 188 and 193: whoever merges later rebases, runs `pnpm refresh:runtime` and takes the next patch. Other epics' managers need a note before merge.

## Questions
None.
