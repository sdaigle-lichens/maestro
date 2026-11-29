Round 2

Redirect from m002 (round 1):

> "Host fallback. Criterion 3 says that with no live manager, the worker asks in its own session. A host worker can see whether its manager is live, so it must fall back by itself when the manager isn't live, without anyone passing --unreachable. Cover it with a test. How it checks is your call."

- Addressed. A host worker counts its manager as live under the task claims' liveness rule (fresh heartbeat, else a log written within 15 minutes), looked up through the `gate-project.ts` roots. Not live: `approval-request` prints a fallback, `approval-check` says not applicable, and the gate lets the worker ask in its own session. A recorded user answer still counts. New test file covers it.

> "Docker with a dead manager: the user accepted this limit. Document it in the manager skill and the /maestro setting text, naming `approval-request --unreachable` as the way to unblock. No timeout."

- Addressed in the manager skill, orchestrator template, `land-the-task`, the command and gate messages, and the `/maestro` setting text.

## Goal

Unchanged from round 1.

## Deviations

- A host worker already waiting is not woken when its manager dies; it falls back at its next check, request or question.
- A host manager whose session name is not recorded, or idle over 15 minutes with no heartbeat, is treated as not live, so the worker asks in its own session.

## Decisions

- No other design change. Not exercised with a real Claude session or container.

## Touches

- `epics.ts`, `manager-approval.ts`, epic CLI and gate, libs, manager and `land-the-task` skills, orchestrator template, `routes/maestro.tsx`, new test `approvals-in-manager-liveness-194.test.ts`.

## Sibling impact

- Merge order per Manager direction: 192, 194, then 188, 191, 187.

## Questions

- None.
