# Workflows slice

`MaestroWorkflowsSlice` carries `agents_available`, `skills_available`, `workflow_instances` and
`workflows`, written as one unit. It has several writers: the `SKILL.md`'s slice-merge section lists them
and the read-before-write rule they owe.

A **`MaestroInstanceV3`** is a reusable agent+skills pairing; it keys off the agent's frontmatter
`name`, not a fixed roster, which is what lets Maestro dispatch to any agent on the machine. A
**`MaestroWorkflowV3`** holds `MaestroNodeV3`s (which point at instances) and `MaestroEdgeV3`s (the
success and condition paths between them). `success-path.ts` turns that graph into the ordered
agent→skill sequence the orchestrator renders as its HANDOFFS list.

## The declarative spec

`workflow-spec.ts`'s `applyWorkflowSpec`/`workflowToSpec` produce a workflow without the canvas.
`WorkflowSpec` (`{ name, steps, conditions? }`, in `contracts.ts`)
is a compact, declarative alternative to hand-written `MaestroNodeV3`/`MaestroEdgeV3` graph JSON:
`steps` is the success chain as step tokens in `seed.ts`'s own vocabulary (`"human_review-1"`, `"manager_review-1"`,
`"skill:<id>"`, or a bare `workflow_instances` name), `conditions` are `{from, to, label}` edges, on
or off the success path. Applying a spec writes the exact same `MaestroWorkflowV3` shape as every
other writer — no schema change — and reuses `seed.ts`'s layout functions (`sideTracker`,
`BASE_STEP`/`PER_SKILL_STEP`, both exported for this) for node positions, handle sides and
condition-label placement rather than inventing new geometry. `workflowToSpec` is the inverse, for
showing a workflow's current spec back to a user before an `update`.

The CLI half — `plugins/maestro/scripts/maestro-workflow-spec.cjs`, invoked by the `create-workflow`/
`update-workflow` skills — is the one part of this mechanism that touches the filesystem: it does its
own `readConfig` → `applyWorkflowSpec` → `writeConfig` → re-render cycle against
`.claude/maestro.json`, entirely outside the app and its `mergeSlice`/IPC path.

Its `delete --name <wf>` command runs `workflow-spec.ts`'s pure `deleteWorkflow`. It refuses to delete
the only workflow, because every reader assumes at least one exists. It keeps the workflow's
`workflow_instances` and reports the ones no remaining workflow places as `unplacedInstances`,
following the same rule as removing a step on `update`.

**Trap: renaming a condition's `label` on `update` does not preserve its prior exit side.** An
existing condition edge keeps its stored `sourceHandle`, but it is matched by `from|to|label`, so a
spec that only changes a `label` (not the endpoints) misses the match and takes whatever
`sideTracker` computes fresh — which can flip which side of the node the curve leaves from. Likely
harmless, but not something to assume away if a future change adds edge-preserving behavior here.

Files: `src/core/types.ts`, `src/core/success-path.ts`, `src/core/render.ts`, `src/core/workflow-spec.ts`.
