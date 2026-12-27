# Config validation

`src/core/config-validate.ts` reports problems a saved config can hold; it **never repairs
anything**. `validateConfig(cfg, agentFileExists?)` is the aggregate: `duplicateAgentTypes` always, plus
`generatedStepIssues` (`351`) when the caller passes `agentFileExists`. That second check reports a placed
named step whose agent file is missing, whose names do not match its step, or whose name several step texts share.

## Duplicate agent types are validated, not merely prevented

Two placed instances in one workflow pointing at the same bare agent (`maestro:backend` vs
`backend`) break route dedup, skill injection and channel lanes at runtime — the canvas already
refuses to create this (`placedAgentTypes`), but a hand-edited `maestro.json` can still produce it
(`041`). `duplicateAgentTypes(cfg)` reports it per workflow.

**It cannot be imported by the renderer** — it lives outside `contracts.ts`/`text.ts`, the only two
renderer-safe modules in `src/core` — so despite being pure, it is computed in the MAIN process
(`src/main/ipc.ts`'s `workflowsData` handler, only against an on-disk config) and threaded through as
`configIssues: ConfigIssue[]` on `WorkflowsData`, never imported directly into `workflows.tsx`. The
`config-issue-banner.tsx` component renders them.

Four call sites, never auto-fixing. `ipc.ts` and `install.ts` (`InstallReport.configIssues`) run
`validateConfig` with the file check. `applyWorkflowSpec` in `workflow-spec.ts` runs `duplicateAgentTypes` and
reports each pass route an update removed (`removed-pass-route`); both are reported on the result, never refusing the write. The plugin's `maestro-render-orchestrator.cjs`,
which `/maestro-update` runs, calls `duplicateAgentTypes` (`maestro-session` bundle) and
`generatedStepIssues` (`maestro-generated-agents` bundle, only when the project has named steps or generated agents); it still renders.

Naming the second placement as a step is the supported way to dissolve the collision: see `workflow-view`.

Files: `src/core/config-validate.ts`, `src/main/ipc.ts`, `src/core/install.ts`,
`src/core/workflow-spec.ts`, `src/renderer/src/components/config-issue-banner.tsx`.
