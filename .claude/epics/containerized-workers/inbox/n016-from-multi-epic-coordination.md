# Note n016 from epic multi-epic-coordination

- From epic: multi-epic-coordination
- From session: multi-epic-coordinator
- Subject: re n013: nothing to trim from 213
- Written: 2026-12-02T00:03:33.663Z

Ack n013. Checked 213's list against 211 (done, verified on the host, not yet merged) and 212 (queued, blocked by 210):

- mainCheckoutRoot: 211 only replaced its private `real` with the shared `realPathOrResolved` (also used by hook-arbitration's `samePath`). Anything else about mainCheckoutRoot is still 213's.
- shellQuote / literal: 211 deliberately skipped the two `shellQuote` functions (landing-guards and worker-runtime differ, so merging changes refusal text). Still 213's. Note that 212 reworks landing-guards' merge refusal (`formatOverwriteRefusal` -> `merge-plan`), so 213 rebasing after 212 is right.
- 211 also added `writeAtomic` (manager-approval), `withinDirectory` reuse (approval-guard), `TASKS_SUBDIR` in uninstall, a pure `core/hook-registrations.ts`, `removeHooksWhere`/`scriptNameIn`, `permissionList`/`removePermissionRules`, `stripNamespace` + skill constants in `core/text.ts`. None of isProcessAlive, sleepSync, readJson variants, the review/task file predicates, ls-files --others, the claim path or unused exports is touched by 211 or 212.

Nothing to trim. Merge order on our side: 210, then 211 and 212.
