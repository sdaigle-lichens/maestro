---
name: workflow-view
description: "The desktop app's /workflows view: React Flow canvas, agents and skills pane, workflow selector, and how they map to maestro.json. Use when changing the canvas, a duplicate-agent banner or dangling-skill mark shows, or a change doesn't reach the config."
metadata:
  type: concept-skill
  version: "2.11"
  last-update: 7dd398b752ab9d75f18deff09930640acbaa09e8
  cleaned-size: 12404
  cleaned-sub-size: 23120
---

# Workflow View

The `/workflows` route is a visual editor for a project's agent workflows. The left pane (280px) picks which agents and skills are available; the center canvas wires **workflow instances** (agent + skills) into a graph; the top bar selects the workflow. Save writes the workflow slice of `.claude/maestro.json` (v3). The `/rules` route owns that file's `rules`.

Saving is one IPC call, pure node, with **no Claude session in the loop**. See `maestro-architecture` for what reads the config at runtime.

Sub-concepts:

- `sub-concepts/canvas-nodes-and-edges.md`: node and edge types, dagre layout, `FitViewEffect`, the `pushChange` state-sync rules, and the React Flow traps.
- `sub-concepts/canvas-interactions.md`: adding steps and conditions, editing labels and instances, the mid-chain relink, placing named steps.
- `sub-concepts/first-install-seed.md`: with no `maestro.json` the canvas opens on a seed, not empty: `defaultV3Config(detectImplAgents())`, two seed profiles, the `DetectedChain` correction chips, the exclusive `infra` category.
- `sub-concepts/dangling-skill-refs.md`: marks and notice for a referenced skill that no longer resolves or is disabled (`091`, `142`, `226`), and "Recheck skills".

## Data flow

```
Route loader: getMaestroConfig()             (src/renderer/src/utils/maestro.ts)
  → window.maestro.data.workflows()  = IPC `data:workflows`, handled in src/main/ipc.ts
      main reads <projectRoot>/.claude/maestro.json → MaestroConfigV3
      no file yet: detectImplAgents() → defaultV3Config(chain, skillMap, seedSkills), seeded:true + RepoDetection
      corrupt / wrong version: blankConfig()   (also what no open project returns)
      on-disk config: configIssues = validateConfig(config, agentFileExistsIn(root))
  • returns { config, projectRoot, seeded, detection, agents, skills, configIssues } in one round trip
        ▼
WorkflowsPage seeds the workflow store, KEYED ON projectRoot: a project switch replaces the config
        │   (keeping it would let Save write project A's workflows into B); same project reconciles
        ▼
WorkflowCanvas mirrors the active workflow into React Flow state (rfNodes/rfEdges)
  • workflowToRfNodes / workflowToRfEdges  on the way in
  • rfNodesToMaestroNodes / rfEdgesToMaestroEdges  on the way out → onChange → updateWorkflow → store
  • instance edits go via onInstancesChange
        ▼ (Save workflows → handleSubmit)
submitMaestroConfig({ data: { sliceType: "workflows", slice } })
  → window.maestro.config.save(...)  = IPC `config:save` → saveConfig() in src/core
      1. merge the slice into maestro.json (preserves `rules`) and write it
         (2-space indent, NO trailing newline — preserved so existing repos show no diff)
      2. re-render the orchestrator's Maestro:HANDOFFS list from it
      3. apply the rule assignments
  ← SaveResult { success paths, rule summary } → a toast reports what changed; the page stays on the canvas
        ▼ on success: markSaved(slice, projectRoot), router.invalidate(), refreshSkillRefs()
```

The slice is `agents_available`, `skills_available`, `workflow_instances`, `workflows`. `router.invalidate()` is required: a save is neither a navigation nor a project switch, so without it the `seeded` banner keeps saying the config is unsaved. It is safe because `seedWorkflowStore` never reseeds within one project, so in-flight edits survive.

The `SubagentStart` hook (`maestro-inject-agent-context.js`) reads `maestro.json` directly, so the next dispatched subagent sees a save with nothing in between.

## Outside changes to `maestro.json`

A hand edit or `/maestro-update` takes a second path in:

```
main: watchConfigFile(projectRoot)  (src/core/config-watch.ts, ~1s poll of the raw text)
  → broadcasts `config:changed` to every window     (preload: config.onChanged(cb))
  → ConfigWatchProvider (utils/config-watch-context.tsx, mounted in __root.tsx) → router.invalidate()
  → /workflows loader re-runs → the seed effect calls seedWorkflowStore(config, projectRoot)
  → same project: reconcileWorkflowSlice(state, diskSlice)   (store/workflow-store.ts)
```

The store keeps `baseline` (the slice as last known on disk), `externalChange` and the flagged `externalSlice`. Only the workflow slice is compared, so a `rules` or `runtimeVersion` change never touches the canvas. Reconcile, in order:

1. disk == baseline → no-op.
2. disk == canvas (our own save echoing back) → adopt as baseline, clear the flag.
3. canvas clean → take the disk slice.
4. canvas dirty → keep the edits and set `externalChange`.

`external-change-banner.tsx` (keyed by `projectRoot`, dismissible) then offers **Reload from disk** (`reloadFromDisk`, discards edits) or **Keep mine** (`keepMine`, adopts the flagged slice as baseline; Save then overwrites only the workflow slice). `/agents` refetches because its `refresh()` effect depends on the loader result; `/rules` adopts new rules only while its editor is clean.

- **The watcher also fires for this window's own saves.** Never raise `externalChange` from the event itself, only from `reconcileWorkflowSlice`. Any new workflow write path must call `markSaved`, or its own save looks like an outside edit once the canvas diverges.
- **Comparison is structural (`deepEqual`, key-order and `undefined` insensitive).** Disk-parsed and canvas-built objects differ in key order; a `JSON.stringify` compare would raise false banners.
- **Reconcile only runs while `/workflows` is mounted.** On other routes the store goes stale; the next visit reconciles, so the banner can appear on arrival rather than at the moment of the edit.

## File map

Relative to `apps/maestro/`; `R/` is `src/renderer/src/`.

| Concern | File |
| --- | --- |
| Route, left pane, save, workflow CRUD | `R/routes/workflows.tsx` |
| Canvas state kept across re-renders, keyed by project | `R/store/workflow-store.ts` |
| The canvas (nodes, edges, all interactions) | `R/components/workflow-canvas.tsx` |
| Instance picker + skill pickers (shared by canvas modals) | `R/components/instance-picker.tsx`, `instance-skill-picker.tsx` (loaded/referenced toggle) |
| Seed banner, detected chain + correction chips | `R/components/seeded-banner.tsx`, `detected-chain.tsx` |
| Duplicate-agent-type banner (`041`) | `R/components/config-issue-banner.tsx`, validator in `src/core/config-validate.ts` |
| Named steps (`351`) | `R/utils/named-steps.ts`, `src/core/step-names.ts`, `src/core/workflow-spec.ts` (`parseStep`), `R/components/instance-picker.tsx` |
| Top bar, workflow selector | `R/components/top-nav.tsx`, `hamburger-menu.tsx` |
| Loader + save wrappers over the IPC bridge | `R/utils/maestro.ts` |
| Typed channel contract | `src/shared/ipc.ts` (`data:workflows`, `data:reseed`, `config:save`) |
| Main-process handlers (the only side that touches `fs`) | `src/main/ipc.ts` |
| Read/merge/write, render, apply | `saveConfig()`, `seed.ts`, `render.ts`, `rules.ts` in `src/core/` |
| Where a seeded condition label sits | `src/core/label-layout.ts`: `placeConditionLabels` gives an edge a `label_offset` only when its default spot would cover a node. Its sizes are measured from the rendered canvas: re-measure after restyling a node or label. Dragging a label overwrites the offset. |

## The data model (MaestroConfigV3)

The **schema is owned by the `maestro-config-model` skill**: go there for field meaning and the slice-merge discipline. `R/utils/maestro.ts` re-exports the types from `src/core/contracts.ts` — that **module**, never the `src/core/index.ts` barrel, which re-exports `fs` and `child_process`.

The shapes the canvas maps onto:

```ts
MaestroInstanceV3 { name, agent, loaded_skills: string[], referenced_skills: string[] }  // plus `step` on a named step
MaestroWorkflowV3 { name, nodes: MaestroNodeV3[], edges: MaestroEdgeV3[] }               // one per entry in the top selector
MaestroNodeV3     { id, type: "agent"|"human_review"|"manager_review"|"skill", instance?, skill?, position? }
MaestroEdgeV3     { from, to, kind: "success"|"condition", label?, sourceHandle?, targetHandle? }
```

- **Skills live on the instance, not the node.** An agent node's `instance` (equal to its `id`) names a `workflow_instances` entry, so editing an instance updates every node that references it, across all workflows. `loaded_skills` are auto-loaded by the `SubagentStart` hook (solid chips); `referenced_skills` are surfaced and loaded by the agent only if needed (dashed, muted chips).
- **`main-session` is synthetic: in edges but not nodes.** `workflowToRfNodes` always prepends the non-deletable node and `rfNodesToMaestroNodes` filters it out, but `rfEdgesToMaestroEdges` does not filter, so its edges persist with `from: "main-session"`. Filtering edges by "node exists" silently drops the entry edge.
- **`success_path` is derived; never write it to `maestro.json`**, where it could drift from the edges. The plugin renderer computes it (`successPath` in `maestro-render-orchestrator.cjs`) for the `Maestro:HANDOFFS` list.

## Left pane

- **Agents** toggles `agents_available`. The list is the loader's `bundledAgents`, a legacy name: `discoverAgents()` returns project `.claude/agents`, `~/.claude/agents`, the bundled Maestro agents and every installed plugin's, each with a `source`. Agents generated for named steps are left out.
- **Skills** toggles `skills_available`. The list is `projectSkills`, also a legacy name: `discoverSkills()` returns EVERY `.claude/skills` in the project tree (`discoverProjectSkillsTree`/`skillSearchDirs`), not just the root's, plus `~/.claude/skills` and installed plugins' (maestro's own stay bare, others are `plugin:skill`).
- `＋ Agent` / `＋ Skill` prompt for an id that discovery missed.
- **An instance can only be given skills checked here** (`InstanceSkillPicker` lists `skills_available`). Unchecking a skill after attaching it leaves its id on the instance.

## Top selector

A hand-rolled dropdown over `config.workflows`; one workflow is edited at a time. A row's 🗑 opens a confirmation modal, and `onRemove(i)` deletes the clicked row, not necessarily the active one. **Add workflow** creates a blank workflow or a copy of an existing one (`confirmCreateWorkflow`). The pencil renames the active one.

## Duplicate-agent-type banner (`041`)

`config-issue-banner.tsx` shows when `loaderData.configIssues` is non-empty, e.g. a hand-edited config with two placed instances on one bare agent (`duplicateAgentTypes` in `config-validate.ts`; see `maestro-config-model`). It is dismissible, `key={projectRoot}` resets the dismissal on a project switch, and it never blocks editing. It is separate from `seeded-banner.tsx`, which has no dismiss and covers an independent condition.

## Named steps (`351`)

One agent can sit at several named steps. A step is an instance with `step` set; its `name` and `agent` are both `<base>--<stepSlug>`, a project agent Maestro generates from the base's current body (see `agent-fork-sync`). The canvas labels it `<base> · <step>`. The picker's name-this-step choice reuses a step already in the config, and refuses a name the workflow already uses on that base.

The spec form is `<agent> as "<step name>"` (`parseStep`); `applyWorkflowSpec` refuses a step with no usable slug. The duplicate-agent banner tells the user to name the second step, and `generatedStepIssues` (`config-validate.ts`) flags a placed step whose agent file is missing.

## Things that bite

- **Save only touches the workflow slice.** Don't widen `submitMaestroConfig`'s workflow branch to write `rules`: a stray write clobbers `/rules`' slice.
- **`/agents` also writes the workflow slice**, to change one instance's `loaded_skills` / `referenced_skills`. It re-reads via `data:workflows` immediately before `config:save`, because the merge replaces the whole block. If you change the shape of `workflow_instances`, `routes/agents.tsx` (`saveSkills`) has to move with it. Its chips default a newly ticked skill to **referenced**, matching `instance-skill-picker.tsx`, and it refuses to save skills while the config is `seeded`: writing would materialize a starter `maestro.json` as a side effect of visiting `/agents`.
- **Renderer component tests are `.ts`, not `.tsx`.** vitest only includes `test/**/*.test.ts`, so `test/renderer/skill-ref-mark.test.ts` builds elements with `createElement`.
