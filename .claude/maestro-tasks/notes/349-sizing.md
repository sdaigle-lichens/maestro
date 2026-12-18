# 349 — One agent at several named steps, each backed by a generated agent: sizing

No code changed for this note. Measured on main at cf77151e, plugin 0.16.119. Line numbers are on
that commit. Paths are under `apps/maestro/src/core/` unless given in full; `S/` is
`plugins/maestro/scripts/`.

Cold-reviewed once by `maestro:plan-reviewer` (15 findings, none blocking); folded in and cited as
"review F<n>". F11's "no `reviewer-cold/backend.md`" was wrong: the file exists.

Inputs: 345's note (option A chosen: a renamed fork per extra step, `reviewer-cold`), 347's note
("The user's second goal" and its "Scope for the new task" list). Nothing here reopens either choice.

## The two facts everything follows from

1. **The agent's name is the only step identity the hooks receive** (`SubagentStart` gets
   `{ agent_type, agent_id }`, 345). So a step that reuses an agent must reach Claude Code under a
   name of its own. Every one of 345's ~25 type-keyed places then works unchanged, because they key
   on `bareAgentName(inst.agent)`: **if a reused step's instance carries the generated name as its
   `agent`, routes, lanes, resume, skills, logs and metrics all separate by themselves.** What does
   not separate by itself is the short list of places that give a *role* by a hard-coded name
   (below): those must resolve through the template.
2. **Instances are global, not per workflow.** `maestro.json` keeps one `workflow_instances` list;
   a workflow's nodes reference an instance by name, and one instance can sit in several workflows
   (`reviewer` is in 5 of this repo's 9). So the generated agent belongs to the **instance**, not to
   a (workflow, step) pair: one `reviewer--cold-review` serves every workflow that places the
   "cold review" step.

## Item by item

### 1. Name scheme

`<base>--<step-slug>`: `reviewer--cold-review`, `scribe--final-docs`. The user names the step
("cold review"); the slug is its kebab form. **The instance is named after the generated agent**
(review F7): `{ name: "reviewer--cold-review", agent: "reviewer--cold-review", step: "cold review" }`.
That is the shape a fork already has (instance name = agent name, 345), so `nodeLabel`
(`success-path.ts:126-128`) and every label consumer stay unchanged, and nothing here touches
`success-path.ts`, which 348 also edits. The canvas shows the `step` text, never the instance name.

- `--` is reserved for generated names: kebab-case allows it (`agent-fork.ts:45`), and no agent in
  the plugin or this repo uses it. A hand-made agent or fork whose name contains `--` is refused at
  creation (~5 lines in `forkAgent`, `agent-fork.ts:114-118`).
- Collision: instances are global (fact 2), so placing reviewer as "cold review" in a second
  workflow **reuses** the existing `reviewer--cold-review` instance. Only a second "cold review"
  step inside one workflow is refused (review F13).
- **The dispatch name is the agent.** `nodeLabel` prints `@<instance name>` (`success-path.ts:128`)
  and the orchestrator template turns that into `subagent_type`
  (`plugins/maestro/templates/maestro/SKILL.md:64`). Because the instance name equals the generated
  agent, HANDOFFS, the plan and 348's `NEXT:` name a real subagent with no code change.
  `laterSteps` already prints `@<agent>` (`handoff-routes.ts:190`).
- The guard (item 6) and the reservation of `--`: a user-tier or Claude-Code-created
  `a--b.md` can still exist, so nothing keys on `--` alone (review F9).
- **Description.** A generated agent needs its own `description:`, or the Agent listing shows two
  identical ones and the model cannot tell the steps apart (346's `reviewer-cold` has the reviewer
  body with a hand-written description). The canvas asks for one line per step, stored on the
  instance (`step_description`), written into the generated frontmatter. Default:
  `<base description> Step: <step name>.`

### 2. Generating from a project agent (`test`, `scribe`)

`forkAgent` refuses a project base (`agent-fork.ts:112`), and here `test` and `scribe` are
project agents (same-name forks of `maestro:test` / `maestro:scribe`, both with records in
`.claude/agent-forks.json`). Generation must not go through `forkAgent`. It needs:

- **Body from the project's own file**, not from the plugin template: the user's customised `test`
  is what they want at the second step. Generation reads `.claude/agents/<base>.md` when it exists,
  else the global template (the same "project copy first" rule as `SKILL.md:64`).
- **Record tier.** `AgentForkRecord.sourceTier` is `"user" | "plugin"` (`contracts.ts:390`), and
  `isUsableRecord` (`agent-fork-record.ts:32`) drops anything else; an app that drops a record
  also erases it on its next write (`writeAllForks`, `:68`, rewrites from what it read). So a new
  `"project"` tier would be wiped by any older app that syncs another fork. Rule: **the generated
  record copies the base's own tier and plugin when the base has a record** (`test` → `plugin`,
  `maestro`), and carries the project body as `templateBody` with `name: test` intact, so
  `templateNameOf` (`fork-template.ts:29`) returns `test`. Only a hand-made project base with no
  record needs `"project"`; older apps may drop that one, and the next save regenerates it.
- **A `generated: { instance, step }` field on the record.** `computeAgentSync`
  (`agent-sync.ts:262`) skips records that carry it: a generated agent is never reviewed or
  "updated", it is re-rendered from its base on every save and `/maestro-update`. Its base, if a
  fork, keeps the normal sync review; regeneration then follows it.
- Role through a chain: `scribe--x` → record says `scribe` → `scribe` is a role name. One hop is
  enough because role lookups key on the base's *name*, and a same-name fork keeps the name.
- **Older apps and plugins see a generated record as an ordinary fork** (review F1). Without the
  `generated` skip, `resolveTemplate` (`agent-sync.ts:148-168`) looks `test` up in `maestro`, and
  `hasTemplateAdvanced` (`:176-198`) compares it with the recorded body, which is the project's
  customised `test`: verdict `refresh`. `/maestro-update` step 4 (`maestro-agent-forks.cjs list`,
  SKILL.md:153-160) then offers `update`, which would overwrite `test--x` with the plugin body,
  and the `/maestro` banner lights on every plugin bump. **Mitigation: each regeneration stamps
  `acknowledgedFrom`** with the base's current plugin version and template hash, so an older
  reader sees "in step" until the next plugin bump, and the next save re-stamps it (~10 lines).
  Rejected alternative: a separate `generated-agents.json`, which plugin ≥ 346 guards do not read,
  so a generated reviewer step would lose its confinement on those runtimes.

**Where generation runs** (review F2). There are three save paths: the app (`saveConfig`,
`save.ts:26`), `/maestro-update`, and the terminal workflow CLI (`maestro-workflow-spec.cjs`,
create-workflow and update-workflow). A sandboxed session cannot write `.claude/agents`; that is why
`agent-forks-update` is an excluded command (`protected-plugin.ts:45`, `:71`, `:450`). **Generation
runs inside `maestro-render-orchestrator.cjs`**, which every path already calls after a save and which
is already excluded (`render`): no new exclusion, no extra `!` line. The app calls the same core
function from `saveConfig`.

Size: new `generated-agents.ts` (~140: slug, render body + frontmatter, write file and record,
stamp `acknowledgedFrom`, delete orphans whose instance is gone), contracts + record reader (~15),
agent-sync skip (~5), render-orchestrator call (~15), `saveConfig` call (~5).

### 3. Handoff and report templates per generated agent

Pair templates resolve by `bare/bare` id: `payloadRoutes` (`handoff-payload.ts:66-97`) resolves
`backend/reviewer--cold-review` through project file → global store → seed, and **drops a route with
no content silently** (`:84`). Two ways:

| | Generate the pair files | **Fall back to the base's pair (recommended)** |
| --- | --- | --- |
| How | copy `.claude/handoffs/backend/reviewer.md` to `backend/reviewer--cold-review.md` and back, on each regeneration | **at resolve time only**: `payloadRoutes` and the stop hook's missing-payload check resolve `<sender>/<generated>` through all three tiers, then `<sender>/<base>`; same for the generated agent as sender. `handoff-sync.ts` (`:62-144`) and its terminal mirror (`maestro-install.js:1191-1233`) leave generated ids as `no-template`, so they never write the overlay file (review F5) |
| Size | ~40 | ~30 in `handoff-payload.ts` and the stop check, ~5 to skip generated ids in sync |
| Files on disk | +2 per step per neighbour | none |
| Override per step | edit the generated copy (overwritten on next regeneration) | write `.claude/handoffs/backend/reviewer--cold-review.md` by hand: it wins over the fallback |

Report format: `collectReportContext` (`S/maestro-inject-agent-context.js:299-303`) reads the
project override and then the global default by bare name; a generated name has neither, so the
step gets no mandatory report. Simplest fix (review F14): the generator writes
`reports["<generated>"] = { id: "<base report id>" }` in `maestro.json`, which
`readProjectReportOverride` (inject hook `:269-277`) already follows; no hook code. Plus
`reportCopyState` (`report-sync.ts:76-85`) not seeding a row for generated names (~3).

The **lane** stays per generated name (`.claude/channels/reviewer--cold-review/backend.1.md`):
that separation is the point.

### 4. Role lookups that key on a name

One helper, `roleOf(roots, agent)`: the record's template name when a record exists
(`forkTemplateOf`, `fork-template.ts:48`), else the bare name. **It reads the same roots as the
channel guard** (`forkRecordRoots`, `channel-write-guard.ts:81-84`: the project dir, then the
worktree's main root), because an ignored-mode worker worktree gets `.claude/agents` copied but
deliberately not `agent-forks.json` (`worktree-footprint.ts:547-559`, `:770-773`; review F3).
Applied at:

| Place | Today | With `roleOf` | Lines |
| --- | --- | --- | --- |
| `TEST_HINT_SENDERS`, `TEST_HINT_RECEIVER` (`handoff-routes.ts:107`, `:110`, `:139-143`, `:166`) | `backend--x` sends no test hints; hints always go to receiver `test` | one hint route per later test-role node, **with that node's own agent as receiver**, since `test--x` reads only its own lane (inject `:559`; review F4); `handoff-routes.ts` is pure, so the resolver is passed in | ~15 |
| Report seeds (above) | none for a generated name | base's report through `reports` | ~5 |
| Scribe gap path: `SCRIBE_LANE` (`handoff-channels.ts:84`, `:317`, `isGapReport :375-376`), inject hook gap delivery (`S/maestro-inject-agent-context.js:568-581`), gap note path (`:742-748`, `report-defaults.ts` text), ack (`S/maestro-subagent-log.js:427`) | gaps land in `channels/scribe/`; `scribe--x` never reads or acks them | a scribe-role agent reads and acks **only the gap reports** in the `scribe` lane, never the base scribe's payloads (inject `:559-575` retires what it reads; review F12); writers keep writing to `scribe` | ~25 |
| `DELIBERATELY_UNROUTED` (`handback-gate.ts:33`, `:80`) | `scribe--x`'s partial hand-back refused | keyed by role | ~3 |
| `CORE_AGENTS` (`S/maestro-workflow-drift.cjs:36`) | `:54-58` already resolves forks (346), and `analyze` passes that fork-aware `isCore` to `implAgentsOf` and `routeOffers` (`:350-351`, `:370`); only `:291` (`agentOf(n) === role`) keys on the name (review F10) | `:291` uses `isCore` | ~3 |
| `isChannelOnlyAgent` (`channel-write-guard.ts:70-80`) | already resolves through the record (346) | none | 0 |
| `run-metrics.ts` `successOrder` (`:258-289`) | each step its own column | **keep**: per-step figures are the useful ones; add the role to the record for grouping, optional | 0–10 |
| `meeting-mode.ts:67,78,121`, `team-meeting.ts` | participants by name | generated agents are not meeting participants (their base is); filter by `generated` | ~5 |

Seed and detect time (`builder-followup-routes.ts`, `seed.ts`, `detect.ts`) never see a generated
agent: generation runs after a workflow exists. Total ~75 + tests, roots included.

### 5. Validators, canvas and picker re-keyed on step name

- `duplicateAgentTypes` (`config-validate.ts:28`, used by `S/maestro-render-orchestrator.cjs:13,57`,
  `install.ts:1217`, `main/ipc.ts:635`, `workflow-spec.ts:271`) **keeps its logic**: generated
  instances carry distinct `agent` values, so it still flags only a hand-edit that puts one agent
  at two steps. Its message changes from "Fork X" to "name the second step" (~3). A new check:
  an instance with `step` whose `agent` is not `<base>--<slug>` or has no file (~25).
- `workflow-spec.ts:145,176-184`'s `placedBareAgents` refuses a second placement in the spec
  syntax; add `reviewer as "cold review"` to the spec and key the check on the resolved agent (~30).
- Canvas `placedAgentTypes` (`renderer/src/components/workflow-canvas.tsx:1101`, filters at
  `:1130`, `:1194`, `:1279`, `:1303`, `:1496-1502`, picker props `:1614`, `:1663`): placing an
  agent already in the workflow opens a "name this step" field instead of being hidden. The
  set becomes "placed step names"; the base agent stays offered (~60).
- `instance-picker.tsx:97-99` offers a fork from the all-placed dead end, only for non-project
  agents (`forkableAgents`); replaced by "add as a named step", offered for every agent, project
  ones included (~50). The fork affordance stays on `/agents`.
- The node shows `reviewer · cold review`; the base is read from the record (~15).
- **The app's agent lists hide generated agents** (records with `generated`): `/agents` shows
  `reviewer` once, tagged with its steps ("also at: cold review"), and offers no edit or fork for
  the generated file, whose edits would be overwritten. The workflows page's Agents checklist
  (`workflows.tsx:290-311`) and the canvas offer from `agents_available` (`:486`) filter them too,
  so a generated agent is never placed or forked directly (review F8). Avatar, type and tag are
  resolved through the base, which `copyAgentAttributeRows` (`agent-fork.ts:72-86`) does only for
  forks (~30 in all). Claude Code's own agent listing
  still shows `reviewer--cold-review`: it must load the file to dispatch it, and its description
  is how the orchestrator tells the steps apart (~35 tokens per session).

### Context cost

About the same as today's hand-made fork: one Agent-listing description per named step (~35
tokens per session) and ~3 HANDOFFS lines in the orchestrator. The generated body (~4 KB) loads
only inside its own subagent run. Falling back to the base's pair templates adds no files and no
injected text. Nothing is saved either: the gain is convenience and safety, not context.

### 6. Agents load at session start

A generated agent file written after a session started may not be dispatchable in that session, and
a worktree made before the save has no file at all. What refuses and what the user is told:

- **A new PreToolUse hook on `Agent`** (matcher `Agent|Task`; no guard runs on `Agent` today, only
  `maestro-session-log.js` on `.*`, `plugins/maestro/hooks/hooks.json:104-112`): when
  `subagent_type` (no `:`) equals the `agent` of a `maestro.json` instance that has `step`, and
  `.claude/agents/<name>.md` does not exist in the session's project dir, deny (never on `--` alone,
  review F9) with:
  `Maestro: "<name>" is the generated agent for the "<step>" step and this checkout has no file for it.
  Save the workflow in the Maestro app or run /maestro-update, commit, then start a new session.` (~50
  + tests, plus ~20 to register the script in `hook-registrations.ts`, `install.ts` and
  `maestro-install.js`'s project-registered form). Generated files are committed with
  `maestro.json` in the same commit, so a tracked-mode worktree branched after the save has both
  and one branched before has neither (consistent: its `maestro.json` does not name the step). An
  ignored-mode worker gets `.claude/agents` by copy at creation (`worktree-footprint.ts:547-559`),
  with the same result.
- **File present but not loaded** (written mid-session): Claude Code's own "agent type not found"
  refuses. One template line (~2): on that error for a `--` name, tell the user to start a new
  session; do not fall back to the base agent (that would run the step with the base's context,
  the silent failure this design removes).
- **Not verified here**, to probe first in the build task (throwaway HOME, or the user runs it):
  whether Claude Code reloads `.claude/agents/` mid-session, and whether PreToolUse fires before
  Claude Code's own agent-type check. If the hook never sees an unknown type, the template line is
  the only refusal; if agents hot-reload, the mid-session case disappears.

### 7. Older runtimes

The generated file is a plain project agent, so Claude Code dispatches it under any runtime. What
degrades in a project that has not re-installed:

| Runtime | Effect |
| --- | --- |
| Plugin ≥ 346 (fork-aware guard) | confined correctly; role lookups by name miss (no test hints for `backend--x`, no report seed, no gap ack for `scribe--x`): degraded, not unsafe |
| Plugin < 346 | `reviewer--cold-review` **not confined** (345's note): the same gap `reviewer-cold` had |
| Any older app | a project-tier record may be dropped on its next fork write; regenerated on the next save |
| Any app or plugin without the `generated` skip | treats generated records as forks; without the `acknowledgedFrom` stamp (item 2) it would offer to overwrite `test--x` with the plugin's `test` body on each plugin bump. With the stamp: quiet until the next bump, re-stamped on the next save |
| No generated file (not committed, or older checkout) | the new hook refuses (new runtime) or Claude Code refuses (older one) |

`maestro-check-runtime.cjs` already flags a stale runtime; nothing to add there.

### 8. Per-step overlays (a cold review gets no builder notes)

The pair fallback (item 3) is wrong for a cold review: it would hand `reviewer--cold-review` the
builder's full payload protocol (`backend/reviewer.md`), exactly what 346 avoided. So the overlay is
**a project pair file**, which wins over the fallback: `.claude/handoffs/backend/reviewer--cold-review.md`
with only the four paths (today's `backend/reviewer-cold.md`).

**Default for a newly named step (open decision, review F6).** Left as is, a step the user names
"cold review" silently gets the builder's full notes unless they also write the overlay file by
hand. Proposed (~40 lines): when the step is named, the canvas asks **"builder notes: full /
paths only / none"**, stored as `payload` on the instance. `paths only` makes the generator write
the four-path overlay pair; `none` means the builder is told to write nothing for that step and the
inject hook delivers no lane to it. Default `full`, except for a channel-only base (`reviewer`,
`refactor`), where it is `paths only`.

Skills already split per instance (`collectAgentSkills`, `success-path.ts`), so a cold review can
carry `loaded_skills` different from the full review's (346's instance does).

### 9. Migrating 346's `reviewer-cold`

Two choices, both safe:

- **Leave it**: a hand-made fork keeps working (fact 1); the canvas shows it as its own agent.
- **Convert** (a one-off data change, no code): instance and agent `reviewer--cold-review`,
  `step: cold review`, `payload: paths only`; `git mv` the agent file and the two handoff files
  (`backend/reviewer-cold.md`, `reviewer-cold/backend.md`); rewrite the record with `generated`;
  update the 9 `reviewer-cold` references in `.claude/maestro.json` and the two in
  `.claude/skills/guard-design/SKILL.md` (`:16`, `:35`; user's hand: `.claude/skills/` is
  sandbox-denied).
  `scripts/guard-diff-check.mjs` prints an edge label, not an agent name: unchanged.

Recommend converting in the build task's last step, after the generator is proven on it.

### 10. Every instance a project agent (345-B), or only reused steps

| | Only reused steps generated | Every instance generated (345-B) |
| --- | --- | --- |
| First placement of `reviewer` | the plugin agent (or the project fork) | a project copy |
| Removes | nothing more | the `maestro:` vs project resolution (`SKILL.md:64`, 722 bytes), many `bareAgentName` calls, `duplicateAgentTypes` |
| Adds | one file per named step | a copy of every placed agent in every project; uninstall cleanup; a migration of every config naming `maestro:<agent>`; the plugin's `agents/` becomes templates (published-surface change) |
| Size | below (option A) | option B below |

## What stays unsolved

- **Two runs of the same step at once** (two `reviewer--cold-review` in parallel): one lane, one
  resume target, as today. Nothing plans it.
- **Dispatching the wrong step** stays possible; 347's `plan_mismatch` and `done` catch it.

## The 347 coded plan and next-action hook (348)

**No change to 348's design.** "Which step a report marks" (347 note) relies on a type appearing at
most once per workflow: generated names keep that true. Because the instance is named after the
generated agent (item 1), labels keep today's shape (`@reviewer--cold-review`, like `@reviewer-cold`)
and this work does not touch `success-path.ts`, so the two land in either order. One condition: 348
must map a report's `agent_type` to its plan step through the instance's `agent` (as
`successPathSteps` does), not by assuming the label is the base agent's name.

## Options

| | **A. Generated agents for named steps (recommended)** | B. Every instance a project agent (345-B) | C. Named forks from the canvas |
| --- | --- | --- | --- |
| What the user does | places `reviewer` again, names the step, writes one description line | same, for every placement | places `reviewer` again; a renamed fork is created (project bases allowed); updates come through the existing fork review |
| Files kept in step | automatically, on save and `/maestro-update` | automatically | by the user, through the `/maestro` fork banner and `/maestro-update` step 4 |
| Hand-editable agent file | no (overwritten) | no | yes |
| Files touched | `generated-agents.ts` (new), `contracts.ts`, `agent-fork-record.ts`, `agent-sync.ts`, `save.ts`, `S/maestro-render-orchestrator.cjs`, `handoff-payload.ts`, `handoff-sync.ts` + `maestro-install.js` (skip generated ids), `handoff-routes.ts`, `handoff-channels.ts`, `handback-gate.ts`, `fork-template.ts` (`roleOf`), `config-validate.ts`, `workflow-spec.ts`, `meeting-mode.ts`, canvas, picker, `workflows.tsx`, `/agents`, `S/maestro-inject-agent-context.js`, `S/maestro-subagent-log.js`, `S/maestro-workflow-drift.cjs`, new `S/maestro-agent-step-guard.js`, `hooks.json`, `hook-registrations.ts`, `install.ts`, template, build | A's, plus `install.ts`/`uninstall.ts` materialisation, a config migration, every `maestro:` resolution, the plugin's `agents/` | A's minus the generator and the `generated` record field; `forkAgent` gains a project-base path |
| Rough lines (source + tests) | **~680 + ~520** (after the cold review) | ~1,200 + ~850 | ~450 + ~350 |
| Removes for the user | the fork detour (picker dead end, naming, handoff files by hand); the "already a project agent" refusal for `test`/`scribe`; drift between a step and its base | A's, plus the `maestro:` duality | the picker dead end and the project-base refusal |
| Adds for the user | a step-name and description field; one committed file per named step; "start a new session" after adding a step | a project copy of every agent in every repo | a fork review entry per step each time the base changes |
| Version bump | patch: the guard is a new script on PreToolUse, an event the plugin already hooks (as 347's B+) | patch by the rule, but breaking for configs naming `maestro:<agent>` | patch |

**Recommendation: A.** It is 347's proposal and the user's stated goal (convenience and safety):
the step always runs with its base's current body, roles follow the base, and a missing agent is
refused with an instruction instead of failing silently. B's extra value is removing the `maestro:`
duality, which is unrelated to placing an agent twice. C keeps every per-step file hand-editable,
which is the drift A is meant to remove.

Suggested order inside A: role lookups + pair/report fallback (useful to forks today) → generator and
record → canvas/picker/spec → PreToolUse guard (after the probe in item 6) → migrate `reviewer-cold`.

## User's choice

Recorded 2026-12-18. The user agreed with every recommendation in this note and with the review
findings folded into it.

1. **Option A** is the target design, built in two tasks:
   - **350 (now, in the token-saving epic):** the first block of the suggested order, i.e. role
     lookups through the fork's template (worker roots included), the pair and report fallback
     to the template at resolve time, and forking a project base that has its own fork record
     (the record copies the base's record field for field). A project base with no record is
     refused; the `project` tier moves to 351.
   - **351 (later, outside the epic so no manager starts it):** the rest of A, i.e. the generator,
     `generated` record, named steps in canvas, picker and spec, app-list filtering, the
     PreToolUse guard after the item 6 probe, and the `reviewer-cold` migration. It starts only
     after the user has run the versions with 348 and 350 a few times and confirmed Maestro is
     stable.
2. Builder notes default: `full`, except `paths only` for a channel-only base. Agreed.
3. Older-runtime mitigation: stamp `acknowledgedFrom` at each regeneration. Agreed.
4. `reviewer-cold`: convert to `reviewer--cold-review` (part of 351).
5. Item 10 is settled by option A: only reused steps are generated.
