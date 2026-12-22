# Report r304: 395-the-orchestrator-takes-the-cold-review-step-after-the-manager-review-and-a-malformed-hand-off-label-is-caught.md

- Task: 395-the-orchestrator-takes-the-cold-review-step-after-the-manager-review-and-a-malformed-hand-off-label-is-caught.md
- Written: 2026-12-22T16:47:20.425Z
- From session: token-saving-395

Outcome: 395 done, committed on task-395 at cbc751c4a68056ffe17f34548884026cb12407b5 (commit approved by the user's recorded answer). Not merged.

Commit: cbc751c4a68056ffe17f34548884026cb12407b5
Run on it: typecheck clean; just check and just lint clean; 7 affected test files 161/161 pass after the host refresh (parity, orchestrator-template-commands, refresh-runtime-script, handback-gate-395, handback-gate-275, next-action-395, next-action-348-hooks).
full verification left to the landing (the tested run in the merge turn).

Findings:
- Cold-review RUN line: the 2,000-char cut was NOT the cause. The RUN line exists only once "manager review" is marked done, which the orchestrator does itself with plan-step; that turn has no subagent report, so no hook printed the next action. Fix: plan-step <label> done|skipped now prints the next-action line (shared printNextAction); pending prints none. Route text added to orchestrator turns: 0 characters.
- Gate miss: the hand-back gate refused at most once per run (refusedThisRun), so after any earlier refusal in the run 'HANDOFF: reviewer/test.3.md' passed. No 388 session log survives, so this is the cause the code allows, not one observed. Fix: a different wrong label is refused again; a channel-path label (a token with '/', or ending .md/.json/.txt) is refused every time; cap MAX_HANDBACK_REFUSALS = 3 a run (manager-accepted); the refusal lists the valid labels.
- Open gap (not fixed): an agent that ends with a plain-text HANDOFF line and never calls SubagentHandback or SendMessage is never seen by the gate; the stop hook still flags it.
- Tests: next-action-395 (387/388 sequence, plan-step skipped), handback-gate-395 (real hook, channel path after an earlier refusal, the cap, two refused ids read by the stop hook). Only the builder ran them against the reverted source.
- This run hit the bug itself: the stale 0.16.147 mirror's plan-step printed no RUN line; the orchestrator found the cold-review edge via next.

Post-mortem: p123 (I handed the user '! pnpm refresh:runtime' inside the container; it failed EBUSY on the read-only settings mount), p124 (stale mirror reproduced the bug in this run), p125 (before-fix proof only from the builder).

Suggested ticket changes / for the merger:
- plugin.json patch bump at the merge (not done here, per the ticket).
- The commit includes .claude/scripts/**, .claude/skills/** and .claude/maestro.json (runtimeVersion 0.16.147 -> 0.16.150, written by the host refresh): host-run change, needs the user's recorded answer at the merge.
- maestro-task-status.cjs grew ~25 lines past the 1,500-line guideline, not split (the CLI split is not cheap).
- Possible follow-up ticket: close the plain-text HANDOFF gap.
