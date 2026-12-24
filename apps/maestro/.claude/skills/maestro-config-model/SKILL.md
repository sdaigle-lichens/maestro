---
name: maestro-config-model
description: "MaestroConfigV3 in .claude/maestro.json: the slice-merge rule that keeps one page's save from clobbering another's, read-before-write, machine-owned fields, and state kept elsewhere. Use when adding a config field, when a saved change vanished, or to ask which file is authoritative."
metadata:
  type: concept-skill
  version: "2.42"
  last-update: 50649fc9ce64ef43edb0ebc6c34426e53fe7791a
---

# Maestro config model (v3)

`.claude/maestro.json` is the single place the two halves of Maestro meet: the desktop app writes it
with no Claude session in the loop, and the runtime hooks read it inside a session with no app
running. Everything else is derived. The schema is `MaestroConfigV3` in
`apps/maestro/src/core/types.ts`; `config.ts` reads, merges and writes it; `save.ts` is the one
entry point the IPC layer calls.

## The shape

| Field                                   | Meaning                                                                                                                                                                             |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version: 3`                            | Schema version. `mergeSlice` re-stamps it on every write.                                                                                                                           |
| `agents_available` / `skills_available` | What the project has offered to the canvas.                                                                                                                                         |
| `workflow_instances`                    | Reusable agent+skills pairings (`MaestroInstanceV3`) that nodes point at.                                                                                                           |
| `workflows`                             | The graphs themselves — `MaestroWorkflowV3`, made of `MaestroNodeV3` and `MaestroEdgeV3`.                                                                                           |
| `rules`                                 | `MaestroRuleV3[]` — rule files and the scopes they are assigned to.                                                                                                                 |
| `reports?`                              | Per-agent report overrides. Absent means "no project-level opinion", and resolution falls through to the global tier. `syncedFrom.baseHash` (`340`) marks a copy `/maestro-update`'s reconcile merged with project edits: it is never refreshed silently. |
| `handoffs?`                             | Per-route `handoff_details` protocol overrides (`033`), keyed `"<sender>/<receiver>"` with **bare** agent names, flat rather than nested. Same absence rule as `reports?`.          |
| `runtimeVersion?`                       | The plugin version whose runtime bundle was last installed here.                                                                                                                    |
| `project_tags?`                         | Which Project Tags catalog entries this project belongs to.                                                                                                                         |
| `start_skills?` / `end_skills?`         | Ordered skill-id lists (`089`): `start_skills.{maestro,to_maestro_tasks,maestro_manager}`, `end_skills.{maestro,maestro_manager}` (`maestro_manager` added in `158`, the epic boundary lists). Resolved by `resolveSkillLists`; once `start_skills` exists it is authoritative. |
| `landing_skill?`                        | The one skill the orchestrator runs last to land a finished task (`192`), or `null` for none. Absent: `maestro:land-the-task` when `end_skills.maestro` lists it, else none. Resolved by `resolveSkillLists` (`landingSkill`); written by the `skill-lists` slice (and once by the install migration below), never through `end_skills`. `193`: `maestro:land-the-task-with-pr` is the other choice. |
| `pr_skill?`                             | `193`: the skill `land-the-task-with-pr` pushes and opens its pull request with, by skill id. Absent or unusable: `git:create-pr`. Resolved by `resolveSkillLists` (`prSkill`); written by the `skill-lists` slice. |
| `landing?`                              | `192`: the clean-main and merge settings (`auto_commit_paths`, `never_commit_paths`, `lock_files`, `lock_timeout_seconds`, `regenerate`, `worktree_teardown` (`284`: a shell command with `{path}`, run before a task worktree is removed; absent, empty or non-string means none; read from the default branch's committed config; a project that does not track `.claude/maestro.json` reads the main checkout's file)). Hand-edited; no slice writes it. Sole reader `resolveLandingSettings` (`landing.ts`). |
| `gates`                                 | **Legacy, no longer read** (`092`), and no longer a field of `MaestroConfigV3` — only a leftover key in an old file. The pre-`089` Step 1 booleans; nothing falls back to them. A re-install runs `seedMissingSkillLists` (`seed.ts`), which fills a missing `start_skills`/`end_skills` with `defaultSkillLists` and deletes `gates`. A present list, even an empty one, is left alone with one exception (`192`): `maestro:land-the-task` listed in `end_skills.maestro` is moved to `landing_skill` (only removed from the list when `landing_skill` already names another choice, `null` included), reported as `landingSkillMigrated`. Only a brand-new config is seeded with a landing skill. |
| `metrics?`                              | `{ recent_runs? }` (`080`) — how many finished runs stay as full records in `.claude/maestro-metrics/metrics.json`. Absent or invalid means 10; `recentRunsLimit` in `run-metrics.ts` is the reader. No slice writes it. |
| `worker_model?`                         | Model epic worker sessions launch with (alias or full id). Trimmed; blank deletes the key. Sole reader `resolveWorkerModel` (`config.ts`); `launchCommandFor` (`epics.ts`) turns it into `--model '<value>'` in `maestro-epic.cjs ready`. Written only by the `worker-model` slice (IPC `data:worker-model` / `project:worker-model:set`, `WorkerModelCard` on `/maestro`). |
| `worker_runtime?`                       | `"host"` (default) or `"docker"` (`175`). `"docker"` makes `maestro-epic.cjs ready` print the containerized launch command (`node .claude/scripts/maestro-worker-runtime.cjs run …`) in place of `claude -n …`. Sole reader `resolveWorkerRuntime` (`worker-runtime.ts`), used by `launchCommandFor` (`epics.ts`). Absent, blank, or any other value means host. Written only by the `worker-runtime` slice (`181`, IPC `project:worker-runtime:set`, the Docker section of `/maestro`); `host` removes the key. |
| `manager_approval?`                     | `true` only (`177`). **Absent or any other value means off.** With `worker_runtime: "docker"`, the epic's manager approves a containerized worker's human-review, commit and merge stops from approval records. Sole reader `resolveManagerApproval` (`manager-approval.ts`). Written only by the `worker-runtime` slice (`181`); `false` removes the key. A worker records the value at launch, so a later change affects only workers started afterwards. Host workers always ask the user. |
| `approvals_in_manager?`                 | `true` only (`194`). **Absent or any other value means off.** Routes a worker's human-review, commit and merge stops to the epic's manager session when a manager is live (host and containerized); the user answers there and only a signed record of that answer settles the stop. Sole reader `resolveApprovalsInManager` (`manager-approval.ts`); recorded per worker at launch like `manager_approval`. Written by the `worker-runtime` slice for either runtime: omitted keeps the stored value, `false` removes the key. Its host protection is permission-level, not isolation. |
| `worker_code_mode?`                     | `true` only (`187`). **Absent or any other value means off**, and it reads off unless `worker_runtime` is `"docker"`. Starts a containerized worker with Claude Code's Code Mode on (`CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1` in the container); guardrails and approval gates are unchanged (the gates match `REPL`). Needs a full model id: an alias is resolved by `resolveCodeModeModel`, anything else refuses the launch before docker is touched. Sole reader `resolveWorkerCodeMode` (`worker-runtime.ts`). Written only by the `worker-runtime` slice; saving Host removes it. Recorded per worker at launch like `manager_approval`; a resume keeps the recorded value. |
| `worker_image?`                         | `{ apt?: string[]; rust?: string; node?: string[]; dockerfile?: string }` (`262`, `273`, `286`): `dockerfile` is a repo-relative path to a committed fragment of RUN, ENV, ARG and `COPY --from=<image>` lines, read from the main checkout at build and launch (`readDockerfileFragment`; missing or refused throws, naming the path). Its bytes are a tag input as `path sha256:<16 hex>`. The page shows it read-only; its save keeps `dockerfile` as the file holds it, and refuses when a stored `node` or `dockerfile` is invalid, naming the key and `.claude/maestro.json`. Checks and placement: `maestro-architecture`'s hooks sub-concept. Extra tools this project's Docker worker image carries — plain Debian package names, an exact Rust version installed with rustup, and extra node majors (`["20"]`, 2 or 3 digits with no leading zero, never the default 22; `null` reads as absent) copied into `/opt/node/<major>`, reached as `/opt/node/<major>/bin/node`; the default node stays first on PATH. The page edits only `apt` and `rust`; its save keeps `node` as the file holds it. Absent means the default image. Part of the image's inputs, so a change makes the launcher report a rebuild. Sole reader and validator `parseWorkerImage` (`worker-runtime.ts`); main re-validates with it on write and rejects with its message, and a stored invalid value reads back empty with `invalid`. Written only by the `worker-image` slice (IPC `data:worker-image` / `project:worker-image:set`, `WorkerImageCard` on `/maestro`); an empty `apt` and a missing `rust` remove the key. |
| `worker_env_file?` | `string`, absolute or `~/` path to a `KEY=VALUE` file (`285`). Passed to a Docker worker's agent run container as `docker run --env-file <path>`; no value reaches argv, a log or the page. Read at every launch and resume, never an image input. Sole reader `checkWorkerSecrets` (`worker-runtime.ts`), run by the launcher before docker. Refused, with the setting named and the launch not started: a relative path, a missing or non-regular file, a path inside the repository or any task worktree, an `export ` line or quoted value (reported by line number), and a reserved name (`ANTHROPIC_*`, `CLAUDE_*`, `HOME`, `PATH`, `NODE_PATH` and every launcher-set name, derived by `launcherEnvNames()`). Written only by the `worker-secrets` slice (IPC `data:worker-secrets` / `project:worker-secrets:set`, the Worker secrets card on `/maestro`); blank deletes the key. |
| `worker_credentials?` | `{ dir: string; env?: Record<string, string> }` (`285`). `dir` is an absolute or `~/` directory, mounted read-only as a whole folder at `/run/maestro-credentials` in the agent run container, with `MAESTRO_CREDENTIALS_DIR=/run/maestro-credentials` set. Each `env` entry maps a variable NAME to a file name inside `dir` (file names: letters, digits, `_ . @ + -` and `/`, no `..`), which the variable is set to as `/run/maestro-credentials/<file>` (for example `AWS_SHARED_CREDENTIALS_FILE` -> `credentials`). Same refusals as the env file (must exist, must be a directory, outside the repository and every task worktree); a name set by both `worker_env_file` and `env` is refused. Sole reader `checkWorkerSecrets`. Written only by the `worker-secrets` slice; an empty `dir` deletes the key. |
| `worker_skip_plugins?` | `string[]` (`279`): plugin ids (`name@marketplace`) the Docker worker image leaves out. `@builtin` ids are always left out; an id no settings file enables is ignored. Shape checked by `parseWorkerSkipPlugins` (`worker-runtime.ts`), which refuses a non-list, a malformed id and `maestro@<any>`. Never an image input by itself: the tag changes only when the carried set changes. Written only by the `worker-skip-plugins` slice (`config.ts` `mergeSlice` arm; an empty list deletes the key; IPC `data:worker-skip-plugins` / `project:worker-skip-plugins:set`, the Skipped worker plugins card on `/maestro`). |
| `worker_services?` | `string[]` (`287`): compose service names a Docker worker reaches, started per worker by `worker-services.ts` at each launch and resume. Shape checked by `parseWorkerServices` (`worker-services-config.ts`): names in the compose service-name form (letters, digits, `_ . -`, starting with a letter or digit); whether each name is a service is checked at launch against the compose file, not here. Never an image input. Written only by the `worker-services` slice (`config.ts` `mergeSlice` arm: trimmed names kept, an empty list deletes the key; IPC `data:worker-services` / `project:worker-services:set`, the Worker services card on `/maestro`). Main re-validates with `parseWorkerServices` before saving. |
| `open_closed_managers?` | `ask` (default), `auto` or `never` (`245`). Absent means `ask`; `ask` is stored as absence. What the sender of a `--needs-reply` note does when the receiving epic's manager is not live. Sole reader `resolveOpenClosedManagers` (`config.ts`); `resolveOpenClosedManagerPolicy` combines it with the always-list into `ask`, `open` or `never` (`openPolicyFor`, `epics.ts`). Written only by the `open-closed-managers` slice (IPC `data:open-closed-managers` / `project:open-closed-managers:set`, `OpenClosedManagersCard` on `/maestro`). |
| `open_closed_managers_always?` | Epic slugs (`245`) whose closed manager a `--needs-reply` note opens without asking, unless the mode is `never`. Trimmed and de-duplicated; an empty list deletes the key. Sole reader `resolveOpenClosedManagersAlways` (`config.ts`). Written by the same slice, and by `maestro-epic.cjs open-always` through `addOpenClosedManagerAlways`, which writes only this key. |
| `auto_spawn_workers?` | `true` only (`251`). **Absent or any other value means off**: the manager asks before spawning, as before. When on, the epic manager starts every `[spawn]` task without asking, on open or resume and when a finished task frees a slot, in merge-plan order. Sole reader `resolveAutoSpawnWorkers` (`config.ts`). Written only by the `manager-spawn` slice (IPC `data:manager-spawn` / `project:manager-spawn:set`, a card on `/maestro`); `false` removes the key. |
| `max_parallel_workers?` | A whole number of at least 1 (`251`). **Absent or anything else means 5.** The cap `maestro-epic.cjs ready` uses when `--cap` is not given; `--cap` still wins. Sole reader `resolveMaxParallelWorkers` (`config.ts`). Written only by the `manager-spawn` slice (same IPC pair); `5` removes the key. |
| `manager_channels?` | `true` only (`249`). **Absent or any other value means off.** On: every manager launch Maestro makes (`open-manager`) appends `--dangerously-load-development-channels plugin:maestro@<marketplace>` as its last argument, the marketplace read from the install and never guessed, and the Epics tab offers the terminal start command with that flag (`236`: `EpicOverview.channelCommand`, or `channelWarning` when the marketplace is unknown; `epic-overview.ts` reads the main checkout's setting). Sole reader `resolveManagerChannels` (`config.ts`). Written only by the `manager-channels` slice; `false` removes the key. |
| `manager_plain_questions?` | `true` only (`266`). **Absent or any other value means off**. On: the epic manager asks the user every question as plain marked text (first line `MANAGER_QUESTION_MARKER`, then the question, numbered options, an invitation to answer with a number or in its own words) instead of the question menu, and the PreToolUse hook `maestro-manager-question-gate` refuses its AskUserQuestion, in any skill it runs, matched on the session id equal to an epic's `manager.session_id` (`epicOfManagerSession`, so a rename is covered). Only a question carrying the approval-escalation marker (`isEscalationQuestion`, the human-review gate's own recognition) stays a menu; an unmarked commit or merge question is refused like any other; the hook fails open. Sole reader `resolveManagerPlainQuestions` (`config.ts`). Written only by the `manager-plain-questions` slice (IPC `data:manager-plain-questions` / `project:manager-plain-questions:set`, a card on `/maestro`); `false` removes the key. |
| `use_maestro_tasks?`                    | A SIBLING of the skill lists, not nested in them (`046`) — the orchestrator's optional Step 4 nudge toward `/to-maestro-tasks`. **Absent means off**.                               |

Named steps (`351`) add three optional fields to a `workflow_instances` entry: `step` (the step text), `step_description` and `payload` (`full`, `paths only` or `none`, checked against `STEP_PAYLOADS`). A named step's `name` and `agent` are both `<base>--<stepSlug(step)>`. The generated agent's own record lives in `.claude/agent-forks.json` as `generated: { instance, step }`, not in `maestro.json`. `generatedStepIssues` (`config-validate.ts`) reports a placed step whose name is wrong, whose agent file is missing, or whose slug collides with another step's.

## Slice merges are the load-bearing rule

Saves never write the whole file. `ConfigSlice` is a union of exactly fifteen shapes — `workflows`,
`rules`, `project-tags`, `skill-lists`, `task-routing` (`046`), `worker-model`, `worker-runtime` (`181`), `worker-image` (`262`), `worker-secrets` (`285`), `worker-services` (`287`), `worker-skip-plugins` (`279`), `open-closed-managers` (`245`), `manager-channels` (`249`), `manager-spawn` (`251`), `manager-plain-questions` (`266`) — and `mergeSlice` copies only that slice's
fields onto the current config. The comment on it is explicit about why: **this separation is the
reason `/workflows` saves can't clobber `/rules` assignments and vice versa, and widening any branch
to write another's fields reintroduces that bug.** Adding a field means deciding which slice owns
it, not appending to whichever save path is nearest. Each slice's type is re-exported from
`contracts.ts` (`MaestroWorker*Slice` and the rest), the only types file the renderer and
`shared/ipc.ts` may import.

**`mergeSlice` has fifteen explicit `sliceType` tests and no `else`, on purpose** (`032`, `046`). It
used to end in a catch-all `else` that happened to mean `project-tags`; that is a latent instance of
exactly the clobbering bug the function's own header warns about, because the _next_ slice added
would have silently inherited the previous one's write. `046`'s `task-routing` arm writes only
`use_maestro_tasks`; `262`'s `worker-image` arm writes only `worker_image`; `287`'s `worker-services` arm writes only `worker_services`. The next slice must add its own test — being forgotten should be a no-op, never
a wrong write.

**`reports` and `handoffs` have no `mergeSlice` arm at all, and that is not an omission.** They are
never written through `config:save`. Their writers are the install-time syncs (`report-sync.ts`,
`handoff-sync.ts`), `/maestro-update`'s report reconcile (`applyReportReconcile` in
`report-reconcile.ts`, `340`) and the explicit save functions (`saveProjectReportOverride`,
`saveProjectHandoffOverride`), each of which does its own `readConfig` → mutate one key →
`writeConfig`. Adding a `sliceType` for either would put a second, racier path onto state that
already has a writer. `033` followed that precedent rather than reopening it.

**A slice can have more than one writer, and then read-before-write is the rule.** The `workflows`
slice now has three. Two go through the app's `mergeSlice`: `/workflows`, and `/agents` (which edits
the selected instance's `loaded_skills` / `referenced_skills`). Because the merge replaces the
_whole_ block, a writer that saves a copy it loaded minutes ago reverts everything the other one did
in between — so `/agents` re-reads via `data:workflows` immediately before calling `config:save`, and
mutates only the one instance in that fresh config. The third never goes through IPC or `mergeSlice`
at all: `plugins/maestro/scripts/maestro-workflow-spec.cjs` runs outside the app process, doing its
own `readConfig` → mutate the named workflow → `writeConfig` cycle — the same discipline enforced by
hand instead of by a merge function ([workflows-slice](sub-concepts/workflows-slice.md)). Any
further writer of an existing slice owes the same.

A hand-edited config can still hold shapes the canvas refuses to create — chiefly two placed
instances in one workflow pointing at the same bare agent. `config-validate.ts` reports those and
never repairs them; see [config-validation](sub-concepts/config-validation.md).

## A new setting's card on `/maestro`

A card for a setting with its own slice is written with the shared hook and frame, never with its own load, dirty and save code (`313`):

- `useSettingsSlice` (`src/renderer/src/utils/settings-slice.tsx`) loads the slice on a project change (a stale reply is dropped), keeps `saved` and `draft`, reports `dirty`, and saves through the card's own set IPC. A refusal toasts `Could not save <what>: <main's message>`.
- `SettingsCard` (`src/renderer/src/components/settings-card.tsx`) draws the bordered frame and uppercase title.
- A card that does not fit (several fields, a read-only part, extra buttons) uses only `SettingsCard`, or keeps its own code with a one-line comment saying why (`ChannelsCard`, `ForkedAgentsCard`, `RemovalCard`).

```tsx
const slice = useSettingsSlice<string, string>({
  viewedRoot,
  load: async () => (await window.maestro.data.workerModel()).workerModel,
  save: (draft) => window.maestro.project.workerModel.set(draft),
  toDraft: (value) => value,
  isDirty: (draft, saved) => draft.trim() !== saved,
  what: "worker model",
});
if (!slice) return null;
return <SettingsCard icon={<SparkleIcon size={12} />} title="Worker model">…</SettingsCard>;
```

The card keeps its own channels; the hook adds no contract.

## What is machine-owned, and what lives elsewhere

- `runtimeVersion` is **the one machine-owned field**. `installRuntime()` and `maestro-install.js`
  stamp it on every install/update (`writeRuntimeVersion`: a no-op with no `maestro.json` or an
  already-current stamp). It is the only field an install rewrites on every run; the other unasked
  writes are one-time — a first install writes the whole seeded config, a re-install fills a
  missing `start_skills`/`end_skills`, drops `gates` and moves a listed landing skill to
  `landing_skill` (`seedMissingSkillLists`, `192`).
- **Session state is not here, and since `064` it is not per-project either.** It lives in
  `<root>/.claude/maestro_sessions/<session_id>/{session.json,log.jsonl,tasks.json}` (plus a
  `worktree.json` pointer when the session works in a worktree) — one directory
  per Claude Code session, ephemeral and separately owned. `session.json` holds
  `{ workflow, generated_instances, run_id }`, so **`run_id` is per session, not per project**;
  anything correlating a run must read it from the calling session's own directory rather than from
  a fixed path. The three flat `maestro_session*.json` names are the pre-`064` layout and survive
  only as `LEGACY_SESSION_FILES`. Path resolution belongs to `src/core/session-paths.ts`; see
  `maestro-architecture` (repo root `.claude/skills/`) for "Which session am I".
- **Per-worker settings are not here either (`181`).** A worker's `runtime`, `manager_approval`, `approvals_in_manager` (`194`) and `code_mode` (`187`) are recorded on its epic's `state.json` at first record (`addWorker`, never overwritten). The approval gate reads that record; `maestro.json` is the fallback only for a worker with no record.
- **The channel-policy record is machine-written (`249`).** `.claude/maestro_channels_blocked.json` (`{blocked, reported_at, epic, by}`, gitignored, in the main checkout) is written only by `maestro-epic.cjs channel-blocked`, never by hand; `--clear` removes it. It is not in `maestro.json`: the org policy follows the user's login, not the repo.
- **Concept-skill state is not here either.** It belongs to the `code-graph` plugin (its own
  marketplace): the `skills` block of `<root>/scribe.config.json`, or the legacy
  `<root>/.claude/concept-skills.json`. Concept skills are a plain `.claude/skills` convention, so a
  repo can keep a reconciled list without Maestro installed. Older docs that say `maestro.json`
  holds `concept-skills-last-update` are stale.

## Files

| File                          | Role                                                                                                                                                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/types.ts`           | The schema — every `MaestroConfigV3` type and slice.                                                                                                                                                           |
| `src/core/contracts.ts`       | Renderer-safe re-exports of the slice types, plus the install contracts (`InstallStatus`, `InstallReport`; their `290` hook-delivery fields belong to `installing-maestro`).                                    |
| `src/core/config-usable.ts`   | `maestroConfigRefusal(raw)` (`096`) — the one "is this existing file installable over" check (unparseable or not `version: 3`), shared by `installRuntime()` and `maestro-install.js` via `maestro-seed`. Pure; `readConfig` is unrelated and still treats those files as a read failure. |
| `src/core/config.ts`          | `maestroJsonPath`, `readConfig`, `readJsonSafe`, `serializeConfig`, `writeConfig`, `mergeSlice`, `blankConfig`, `writeRuntimeVersion`, `resolveUseMaestroTasks`, `readAgentsAvailable`. (`resolveGates`/`DEFAULT_GATES` are gone; the reader is `resolveSkillLists` in `src/core/skill-lists.ts`.) |
| `src/core/config-watch.ts`    | `watchConfigFile` — polls the raw `maestro.json` text (not `fs.watch`) and fires on any difference; main owns the one watcher and broadcasts to every window. |
| `src/renderer/src/utils/config-watch-context.tsx` | `ConfigWatchProvider` — on that broadcast, `router.invalidate()` re-reads every loader-based route. Fires for this window's own saves too; harmless. |
| `src/renderer/src/components/config-issue-banner.tsx` | Dismissible, never blocking list of `ConfigIssue`s; render keyed by project root. |
| `src/renderer/src/components/external-change-banner.tsx` | On `/workflows`: the file changed on disk while the canvas holds unsaved edits — Reload from disk / Keep mine. |
| `src/core/config-validate.ts` | `duplicateAgentTypes`, `validateConfig` — reports collisions across placed instances, never repairs.                                                                                                           |
| `src/core/save.ts`            | `saveConfig` — merge, write, re-render the orchestrator, apply rules.                                                                                                                                          |
| `src/core/render.ts`          | Renders the orchestrator's HANDOFFS list from the config.                                                                                                                                                      |
| `src/core/success-path.ts`    | Derives the agent→skill success path a workflow describes.                                                                                                                                                     |
| `src/core/skill-ref-report.ts` | `skillRefReport` — the IPC-facing dangling-skill report over `findStaleSkillRefs`; advisory, never repairs (see `workflow-view`).                                                                              |
| `src/renderer/src/utils/settings-slice.tsx` | `useSettingsSlice` (`313`) — the load, draft, dirty and save sequence every `/maestro` settings card shares. |
| `src/renderer/src/components/settings-card.tsx` | `SettingsCard` (`313`) — the bordered frame and uppercase title of a `/maestro` settings card. |

## Relationships

- [`workflow-view`](../workflow-view/SKILL.md) and [`rule-view`](../rule-view/SKILL.md) — the two
  editors, one slice each.
- [`global-stores`](../global-stores/SKILL.md) — the classification state that is deliberately
  _machine_-wide instead of living in this per-project file.
- `maestro-architecture` (at the repo root `.claude/skills`) — the runtime that reads this file.

## Sub-concepts

- [Workflows slice](sub-concepts/workflows-slice.md) — instances, nodes, edges and the success path.
- [Rules slice](sub-concepts/rules-slice.md) — rules and their scopes.
- [Reports slice](sub-concepts/reports-slice.md) — per-agent overrides and tier fallback.
- [Handoffs slice](sub-concepts/handoffs-slice.md) — per-route overrides, the path-shaped key, and
  the third tier that `reports` does not have.
- [Project tags slice](sub-concepts/project-tags-slice.md) — catalog membership.
- [Skill-lists slice](sub-concepts/skill-lists-slice.md) — the configurable start/end skill lists,
  and `resolveSkillLists`.
- [Task-routing slice](sub-concepts/task-routing-slice.md) — the `use_maestro_tasks` sibling of
  the skill lists, its two writers and Step 4's reader.
- [Config validation](sub-concepts/config-validation.md) — what a hand-edited config can break, and
  the validator that reports it without repairing.
