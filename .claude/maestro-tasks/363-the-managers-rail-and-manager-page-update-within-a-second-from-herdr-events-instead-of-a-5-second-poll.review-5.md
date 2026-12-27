# 363 merge request

## Changed
Branch task-363 at 5bf8544bcf865a615bffff86ef32faa2e723eb1d. On top of main cc747af77519aaeb19d683064ca10bae710f3712 it adds:
- 122dc977: the feature. The managers rail and the manager page update from herdr `pane.agent_status_changed` events, with a 15 s backstop poll and reconnect with backoff.
- 993858ef: the fix for the badge lag after a fast turn during a running refresh.
- 6204a58a: the merge of cc747af7.
- 5bf8544b: the red-suite fix. The event code moved to the app-only core/herdr-events.ts, and herdr-client.ts is back to main's text.

No file under plugins/ or .claude/scripts changes, and there is no version bump.

## Merge conflicts in 6204a58a, and how I resolved each
- **apps/maestro/.claude/skills/managers-rail/SKILL.md, file table:** I kept both sides. The table has 363's event-subscription and managers-live-updates.ts rows, and 362's `markedQuestionOptions` parser in the core/managers.ts row. Round 4 then reworked the table for herdr-events.ts.
- **apps/maestro/src/renderer/src/routes/manager.$key.tsx, header comment only:** I kept both sides. It names the `managers:activity` reload (363) and the numbered-options pick list (362). No code conflicted.
- **apps/maestro/src/shared/ipc.ts:** git merged it without a conflict. Both `managersActivity` (363) and 362's additions are in.

## Did
- The merge turn's first `tested` was red: 1 parity failure, because maestro-epic.cjs bundles herdr-client.ts.
- You routed it back for one fix attempt, which is 5bf8544b. @reviewer passed it in round 4, and @scribe updated the docs.

## Deviations from the ticket
None.

Open follow-up: the code-graph extract for claude-session-bridge needs a rerun once code-graph is updated. It exited with code 15 because of the version gap between 0.3.78 and 0.3.75.

## Verified
`tested --base cc747af77519aaeb19d683064ca10bae710f3712` on 5bf8544b: `pnpm verify` exited 0, VERIFY PASSED, recorded GREEN. The log is .claude/logs/verify-20261227T004434.log.

Full verification is green on it.
