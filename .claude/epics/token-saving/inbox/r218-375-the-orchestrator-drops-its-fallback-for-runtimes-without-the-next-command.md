# Report r218: 375-the-orchestrator-drops-its-fallback-for-runtimes-without-the-next-command.md

- Task: 375-the-orchestrator-drops-its-fallback-for-runtimes-without-the-next-command.md
- Written: 2026-12-19T19:04:41.702Z
- From session: token-saving-375

# 375 — done

Outcome: the orchestrator's "A runtime without `next`" fallback is removed from the template and the rendered copy. Plugin bumped to 0.16.138.
Commit: e08175b22d16c83910e87c279dc724247fbd8784 on task-375 (5 files). The commit was approved through the epic's recorded answer, r216.

## Gate (acceptance criterion 1)
Template and scripts are refreshed together. Both installers sync the template's managed regions, then copy runtimeAssets() from the same plugin root in one run, stamping runtimeVersion last: plugins/maestro/scripts/maestro-install.js:1564-1586 and :1653; apps/maestro/src/core/install.ts:1066-1080 and :1206. Only those two write the managed regions (install.ts:816, maestro-install.js:163). /maestro-update step 3 (render-orchestrator) refreshes only HANDOFFS. Not covered: a template hand-copied newer than its scripts, which no code path produces.

## Removed instructions, and where each case is now handled
Removed: the "runtime without `next` (prints usage)" trigger; handoff-issues plus routing the HANDOFF line by hand; success → the next step; condition → plan-step pending, then resume-target; a bare agent_id → resume with deliver/superseded/write; missing → the sender writes it first; empty → a cold Task; recording each step with plan-step.
Covered by `next` (settleHandback/nextAction): success → advancePlan; loop-back → resetFrom raises the round; resume → resumeHandover's NEXT: SendMessage; empty → NEXT: Task; open issues and a missing payload → ASK:, then `stop handoff-issues`. Nothing is left uncovered.

## Tests
Removed the "resume-target fallback order (361)" test, which pinned only the removed rule. Added guards on both copies: no fallback text, and the `next` instruction is still there.
Run on the commit's tree, after the host ran refresh:runtime (q039; it changed only the runtimeVersion stamp): orchestrator-template-commands.test.ts + parity.test.ts, 80/80 passed. just typecheck passed.
Full verification left to the landing.

## Findings
- The new guard matches exact wording; a reworded fallback would get past it (@test notCaught).
- The installed maestro plugin (0.16.127) is older than the project runtime.

## Post-mortem
Clean session; nothing recorded.

## Suggested ticket changes
None.
