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

**Pass routes (`417`).** A success edge that starts outside the steps chain (a cold review's pass to
`test`, for example) is a `conditions` entry with `kind: "success"`: `{ from, to, kind: "success", label? }`.
Without `kind` an entry is a condition route and needs a non-blank `label`.

| Case | Result |
| --- | --- |
| `kind` other than `"success"` | refused, nothing written |
| condition route without a label | refused, nothing written |
| second success route from a step that already has one (chain or pass route) | refused, nothing written |

- `workflowToSpec` lists every success edge outside the chain as a pass route, keeping its label if set.
- An update keeps a pass route's stored `sourceHandle`/`targetHandle` (matched by its endpoints) and the
  stored position of every existing node.
- An update that leaves out a pass route the workflow has still applies. `issues` gets
  `kind: "removed-pass-route"` with the exact entry to add back. No issue when the route's `from` or
  `to` step left the workflow, or when the route moved into the steps chain.
- A skill node keeps its stored id on update (the canvas stores `skill-1` for skill `x`), so its position and routes survive.
- Known limits: a label on a success edge inside the chain is dropped by a round trip; a blank pass-route
  label is accepted; a hand-edited workflow with two success edges from one step is read but refused on apply.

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
