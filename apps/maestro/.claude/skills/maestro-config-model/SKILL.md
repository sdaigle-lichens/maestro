---
name: maestro-config-model
description: "MaestroConfigV3 in .claude/maestro.json: the slice-merge rule that keeps one page's save from clobbering another's, read-before-write, machine-owned fields, and state kept elsewhere. Use when adding a config field, when a saved change vanished, or to ask which file is authoritative."
metadata:
  type: concept-skill
  version: "2.56"
  last-update: ea505789dbd7bcccf9b4de7ae8e30efe6a6bf2d9
  cleaned-size: 13079
  cleaned-sub-size: 28781
---

# Maestro config model (v3)

`.claude/maestro.json` is where the two halves of Maestro meet: the desktop app writes it with no
Claude session in the loop, and the runtime hooks read it inside a session with no app running.
Everything else is derived. Paths below are under `apps/maestro/`.

## The shape

| Field | Meaning |
| --- | --- |
| `version: 3` | Schema version. `mergeSlice` re-stamps it on every write. |
| `agents_available` / `skills_available` | What the project has offered to the canvas. |
| `workflow_instances` | Reusable agent+skills pairings (`MaestroInstanceV3`) that nodes point at. |
| `workflows` | The graphs: `MaestroWorkflowV3`, made of `MaestroNodeV3` and `MaestroEdgeV3`. |
| `rules` | `MaestroRuleV3[]`: rule files and the scopes they are assigned to. |
| `reports?` | Per-agent report overrides. Absent means "no project-level opinion"; resolution falls through to the global tier. `syncedFrom.baseHash` (`340`) marks a copy `/maestro-update`'s reconcile merged with project edits: it is never refreshed silently. |
| `handoffs?` | Per-route `handoff_details` protocol overrides (`033`), keyed `"<sender>/<receiver>"` with **bare** agent names. Same absence rule as `reports?`. |
| `runtimeVersion?` | The plugin version whose runtime bundle was last installed here. Machine-owned. |
| `project_tags?` | Which Project Tags catalog entries this project belongs to. |
| `secret_scan?` | `432`: whether install and update keep Maestro's git secret-scan hook. Written only by the terminal installer's `--secret-scan on\|off` (read-modify-write, no slice). Reader `secretScanSetting` (`secret-scan-hook.ts`). Absent means not asked: nothing is installed. |
| `start_skills?` / `end_skills?` | Ordered skill-id lists (`089`): `start_skills.{maestro,to_maestro_tasks,maestro_manager}`, `end_skills.{maestro,maestro_manager}`. Reader `resolveSkillLists`. |
| `landing_skill?`, `pr_skill?` | The one skill run last to land a task (`192`), and the one `land-the-task-with-pr` opens its PR with (`193`). Written by the `skill-lists` slice; see [skill-lists-slice](sub-concepts/skill-lists-slice.md). |
| `landing?` | `192`: clean-main and merge settings (`auto_commit_paths`, `never_commit_paths`, `lock_files`, `lock_timeout_seconds`, `regenerate`, `worktree_teardown`). Hand-edited; no slice writes it. Sole reader `resolveLandingSettings` (`landing.ts`). `worktree_teardown` (`284`) is a shell command with `{path}`, run before a task worktree is removed; absent, empty or non-string means none. It is read from the default branch's committed config, or from the main checkout's file when the project does not track `.claude/maestro.json`. |
| `verify_command?` | `170`: the full verification command `maestro-task-status.cjs merge` runs on the merged result. Absent means detect it (`verify-command.ts`). Hand-edited; no slice writes it. Sole reader `resolveConfiguredVerifyCommand` (`config.ts`). |
| `metrics?` | `{ recent_runs? }` (`080`): how many finished runs stay as full records in `.claude/maestro-metrics/metrics.json`. Absent or invalid means 10. Reader `recentRunsLimit` (`run-metrics.ts`). No slice writes it. |
| `use_maestro_tasks?` | The orchestrator's optional Step 4 nudge toward `/to-maestro-tasks` (`046`). A SIBLING of the skill lists, not nested in them. **Absent means off**. |
| `worker_*?`, `manager_approval?`, `approvals_in_manager?` | How epic workers launch and who approves their stops: [worker-settings](sub-concepts/worker-settings.md). |
| `open_closed_managers*?`, `auto_spawn_workers?`, `max_parallel_workers?`, `manager_channels?`, `manager_plain_questions?` | How an epic manager behaves: [manager-settings](sub-concepts/manager-settings.md). |
| `gates` | **Legacy, no longer read** (`092`) and not in the type: a leftover key in an old file. |

Named steps (`351`) add three optional fields to a `workflow_instances` entry: `step` (the step text), `step_description` and `payload` (`full`, `paths only` or `none`, checked against `STEP_PAYLOADS`). A named step's `name` and `agent` are both `<base>--<stepSlug(step)>`. The generated agent's own record lives in `.claude/agent-forks.json` as `generated: { instance, step }`, not in `maestro.json`.

## Slice merges are the load-bearing rule

App saves never replace the whole config: `mergeSlice` copies only the saved slice's fields onto the
current one. **This separation is the reason `/workflows` saves can't clobber `/rules` assignments and
vice versa; widening any branch to write another's fields reintroduces that bug.** Adding a field means
deciding which slice owns it, not appending to whichever save path is nearest.

`ConfigSlice` is a union of fifteen shapes: `workflows`, `rules`, `project-tags`, `skill-lists`,
`task-routing`, `worker-model`, `worker-runtime`, `worker-image`, `worker-secrets`, `worker-services`,
`worker-skip-plugins`, `open-closed-managers`, `manager-channels`, `manager-spawn`,
`manager-plain-questions`. Each slice's type is re-exported from `contracts.ts`, the only types file the
renderer and `shared/ipc.ts` may import.

**`mergeSlice` has one explicit `sliceType` test per slice and no `else`, on purpose.** With a catch-all,
the next slice added would silently inherit another's write. A new slice must add its own test: being
forgotten should be a no-op, never a wrong write.

**`reports` and `handoffs` have no `mergeSlice` arm, and that is not an omission.** Their writers are
the install-time syncs (`report-sync.ts`, `handoff-sync.ts`), `/maestro-update`'s report reconcile
(`applyReportReconcile` in `report-reconcile.ts`, `340`) and the explicit save functions
(`saveProjectReportOverride`, `saveProjectHandoffOverride`), each doing its own `readConfig` → mutate one
key → `writeConfig`. A `sliceType` for either would put a second, racier path onto state that already
has a writer.

**A slice can have more than one writer, and then read-before-write is the rule.** The merge replaces
the _whole_ `workflows` block, so a writer that saves a copy it loaded minutes ago reverts everything
another did in between. Any further writer of an existing slice owes the same discipline as these:

- `/workflows`, through `config:save`.
- `/agents`, which edits the selected instance's `loaded_skills` / `referenced_skills`: it re-reads via
  `data:workflows` immediately before `config:save` and mutates only that instance.
- `applyProjectTagsSet` (`main/ipc.ts`), which adds agents matching a new tag to `agents_available` from
  a fresh `readConfig`.
- `plugins/maestro/scripts/maestro-workflow-spec.cjs`, outside the app and `mergeSlice`: its own
  `readConfig` → mutate the named workflow → `writeConfig` ([workflows-slice](sub-concepts/workflows-slice.md)).

## A new setting's card on `/maestro`

A card for a setting with its own slice uses the shared hook and frame, never its own load, dirty and
save code (`313`). Copy `WorkerModelCard` (`src/renderer/src/components/maestro-settings/workers-section.tsx`), the smallest one. A new card goes in the section module of its sidebar section.

- `useSettingsSlice` (`src/renderer/src/utils/settings-slice.tsx`) loads the slice on a project change (a stale reply is dropped), keeps `saved` and `draft`, reports `dirty`, and saves through the card's own set IPC, which the card still has to add. A refusal toasts `Could not save <what>: <main's message>`.
- `SettingsCard` (`src/renderer/src/components/settings-card.tsx`) draws the bordered frame and uppercase title.
- A card that does not fit uses only `SettingsCard`, or keeps its own code with a one-line comment saying why (`RemovalCard`).

## What is machine-owned, and what lives elsewhere

- `runtimeVersion` is **the one machine-owned field**, and the only one an install rewrites on every
  run: `installRuntime()` and `maestro-install.js` stamp it (`writeRuntimeVersion`: a no-op with no
  `maestro.json` or an already-current stamp).
- An install's other unasked writes are one-time. A first install writes the whole seeded config, the
  only case that seeds a landing skill. A re-install runs `seedMissingSkillLists` (`seed.ts`): it fills
  a missing `start_skills`/`end_skills` with `defaultSkillLists` and deletes `gates`. A present list,
  even an empty one, is left alone, with one exception (`192`): `maestro:land-the-task` listed in
  `end_skills.maestro` moves to `landing_skill` (only removed from the list when `landing_skill` already
  names another choice, `null` included), reported as `landingSkillMigrated`.
- **Session state is per session, not per project (`064`).** It lives in
  `<root>/.claude/maestro_sessions/<session_id>/{session.json,log.jsonl,tasks.json}` (plus a
  `worktree.json` pointer when the session works in a worktree). `session.json` holds
  `{ workflow, generated_instances, run_id }`, so anything correlating a run must read `run_id` from the
  calling session's own directory, never a fixed path. The flat `maestro_session*.json` names are the
  old layout (`LEGACY_SESSION_FILES`). Paths belong to `src/core/session-paths.ts`; for "Which session
  am I", see `maestro-architecture`.
- **Per-worker settings (`181`).** A worker's `runtime`, `manager_approval`, `approvals_in_manager` and
  `code_mode` are recorded on its epic's `state.json` at first record (`addWorker`, never overwritten).
  The approval gate reads that record; `maestro.json` is the fallback only for a worker with no record.
- **The channel-policy record (`249`)** is `.claude/maestro_channels_blocked.json`; see
  [manager-settings](sub-concepts/manager-settings.md).
- **Concept-skill state** belongs to the `code-graph` plugin: the `skills` block of
  `<root>/scribe.config.json`, or the legacy `<root>/.claude/concept-skills.json`. Older docs that say
  `maestro.json` holds `concept-skills-last-update` are stale.

## Files

| File | Role |
| --- | --- |
| `src/core/types.ts` | The schema: every `MaestroConfigV3` type and slice. |
| `src/core/contracts.ts` | Renderer-safe re-exports of the slice types, plus the install contracts (`InstallStatus`, `InstallReport`; their `290` hook-delivery fields belong to `installing-maestro`). |
| `src/core/config.ts` | `readConfig`, `writeConfig`, `mergeSlice`, `writeRuntimeVersion` and most `resolve*` readers. |
| `src/core/save.ts` | `saveConfig`, the one entry point the IPC layer calls: merge, write, re-render the orchestrator, apply rules. |
| `src/core/config-usable.ts` | `maestroConfigRefusal(raw)` (`096`): the one "is this existing file installable over" check (unparseable or not `version: 3`), shared by `installRuntime()` and `maestro-install.js` via `maestro-seed`. `readConfig` is unrelated and still treats those files as a read failure. |
| `src/core/config-validate.ts` | Reports what a hand edit can break, never repairs. |
| `src/core/config-watch.ts` | `watchConfigFile` polls the raw `maestro.json` text (not `fs.watch`) and fires on any difference; main owns the one watcher and broadcasts to every window. |
| `src/renderer/src/utils/config-watch-context.tsx` | `ConfigWatchProvider`: on that broadcast, `router.invalidate()` re-reads every loader-based route. Fires for this window's own saves too; harmless. |
| `src/renderer/src/components/config-issue-banner.tsx` | Dismissible, never blocking list of `ConfigIssue`s; render keyed by project root. |
| `src/renderer/src/components/external-change-banner.tsx` | On `/workflows`: the file changed on disk while the canvas holds unsaved edits (Reload from disk / Keep mine). |
| `src/core/render.ts` | Renders the orchestrator's HANDOFFS list from the config. |
| `src/core/success-path.ts` | Derives the agent→skill success path a workflow describes. |
| `src/core/skill-ref-report.ts` | `skillRefReport`: the IPC-facing dangling-skill report over `findStaleSkillRefs`; advisory (see `workflow-view`). |

## Relationships

- [`workflow-view`](../workflow-view/SKILL.md) and [`rule-view`](../rule-view/SKILL.md): the
  `workflows` and `rules` editors.
- [`global-stores`](../global-stores/SKILL.md): classification state that is deliberately
  _machine_-wide instead of per-project.
- `maestro-architecture` (repo root `.claude/skills`): the runtime that reads this file.

## Sub-concepts

- [Workflows slice](sub-concepts/workflows-slice.md): instances, nodes, edges, the success path, and
  the declarative workflow spec.
- [Rules slice](sub-concepts/rules-slice.md): rules, their scopes, and the file moves a save causes.
- [Reports slice](sub-concepts/reports-slice.md): per-agent overrides and tier fallback.
- [Handoffs slice](sub-concepts/handoffs-slice.md): per-route overrides, the path-shaped key, and
  the third tier that `reports` does not have.
- [Project tags slice](sub-concepts/project-tags-slice.md): catalog membership.
- [Skill-lists slice](sub-concepts/skill-lists-slice.md): the start/end skill lists, the landing and PR
  skills, and `resolveSkillLists`.
- [Task-routing slice](sub-concepts/task-routing-slice.md): `use_maestro_tasks`, its two writers and
  Step 4's reader.
- [Worker settings](sub-concepts/worker-settings.md): model, runtime, approvals, image, secrets,
  services and skipped plugins of epic workers.
- [Manager settings](sub-concepts/manager-settings.md): closed managers, spawning, channels and plain
  questions.
- [Config validation](sub-concepts/config-validation.md): what a hand-edited config can break, chiefly
  two placed instances of the same bare agent.
