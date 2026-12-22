# 395 — manager review, round 1 (direction brief)

## Goal
The cold-review RUN line reaches the orchestrator right after the manager review is passed, and the hand-back gate refuses a channel path written as a HANDOFF label, naming the valid labels.

## Deviations
- No route text was added to orchestrator turns (0 chars). The reproduction showed the 2,000-char cut was NOT the cause.
- 388's session log is gone, so the gate's miss is the cause the code allows, not one observed live.

## Decisions
- Cause 1: the RUN line is computed only once "manager review" is marked done. The orchestrator marks that itself with `plan-step ... done`; no subagent report arrives on that turn, so no hook printed the next action. Fix: `plan-step <label> done|skipped` now ends with the same next-action line `next` prints (shared `printNextAction`); `pending` prints none. The stop text, the worker on-track message and one template SKILL.md bullet say to act on that line.
- Cause 2: the hand-back gate refused at most once per run (`refusedThisRun`), so any later wrong label in the same run passed. Fix: refuse again when the label differs from every label already refused this run; refuse a channel-path label (a token with `/`, or ending .md/.json/.txt) every time; cap at 3 refusals a run. The refusal lists the valid labels.
- Not fixed: an agent that writes a plain-text HANDOFF line without SubagentHandback/SendMessage is never seen by the gate (the stop hook still flags it).

## Touches
handback-gate.ts, types.ts, plugin-entries/maestro-session.ts, stop-instructions.ts, worker-delivery.ts; plugins/maestro/scripts/maestro-handback-gate.js, maestro-task-status.cjs; templates/maestro/SKILL.md (STEPS wording); regenerated scripts/lib; new tests next-action-395 and handback-gate-395; comment-only edits in install.ts, hook-registrations.ts, maestro-install.js.

## Sibling impact
The STEPS template changed, so the host needs `pnpm refresh:runtime`. Until then 5 parity/STEPS mirror tests stay red (affected tests otherwise 1159 pass). plugin.json is not bumped (the merger bumps). maestro-task-status.cjs grows ~25 lines and is not split (already over 1,500 lines).

## Questions
- Is the 3-refusals-per-run cap and "same wrong label twice passes" acceptable, or should a repeated invalid label always be refused?
