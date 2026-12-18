# 345 — Placing one agent in several steps: sizing

No code changed for this note. Paths are cited without line numbers (342 is changing relay code).
Counts were measured on main at 0c03187f.

## The one fact everything follows from

`SubagentStart` (and every later hook) receives `agent_type` and `agent_id`, never the workflow instance.
So every runtime lookup keys a step by `bareAgentName(inst.agent)` (53 call sites across core and the
plugin scripts). Two steps on one type merge. Two steps on two **different types** never do, which is why
041 made a renamed fork (`reviewer-cold`, a project copy of `reviewer`) the supported way to place an
agent twice.

A second gap found while sizing: the orchestrator never learns an instance's `agent`. HANDOFFS shows
`@<instance name>` (`success-path.ts` `nodeLabel`), and the template turns that name into `subagent_type`
(`plugins/maestro/templates/maestro/SKILL.md`, the agent-step bullet). An instance named
differently from its agent dispatches a subagent that does not exist. **A fork works only when its
instance has the fork's name** (the picker's default).

## Every place that keys a step by agent type

Paths are under `apps/maestro/src/core/` unless they are given in full. "Fork" means a renamed project
fork such as `reviewer-cold`.

| Path / function | What it does with the type | Same type twice | Renamed fork | Instance keying would change |
| --- | --- | --- | --- | --- |
| `handoff-routes.ts` `handoffRoutes`, `routesFrom`, `handoffPairs` | dedups on `<bare sender> <label>`; pair id `sender/receiver` | second route with the same label silently dropped; routes merged | distinct sender, works | key on instance, ~30 lines |
| `handoff-routes.ts` `laterSuccessSteps` | first node whose type matches | second step gets the first's later steps | works | ~15 |
| `handoff-routes.ts` `TEST_HINT_SENDERS`, `TEST_HINT_RECEIVER` | role by hard-coded name | — | a `backend` fork sends no test hints; a `test` fork gets none | role lookup, ~10 |
| `success-path.ts` `collectAgentSkills` | `bareAgentName(inst.agent) === agentType` | both instances' skills merged | works | ~20 |
| `success-path.ts` `nodeLabel` + the orchestrator template's dispatch bullet | instance name shown and dispatched as the type | — | works only if instance name = fork name | render `@inst (agent X)`, ~15 |
| `handoff-channels.ts` `laneFor`, `writeStamp`, `senderOf` | lane `<receiver>/<bare sender>.1.md` | one lane, last write wins, cross-stamping | own lane, works | ~40 |
| `handoff-channels.ts` `SCRIBE_LANE`, `isGapReport`, `acknowledgeGaps` | hard-coded `scribe` | — | `scribe-cold` never gets skill-gap reports | role lookup, ~15 |
| `handoff-seeds.ts`, `handoff-defaults.ts`, `handoff-sync.ts`, `handoff-payload.ts` `payloadRoutes` | template id `bare/bare` | one template for both | **no seed or global row for `backend/reviewer-cold`; `payloadRoutes` drops a route with no content, silently.** A project file in `.claude/handoffs/` is enough | fall back to template name, ~30 |
| `.claude/handoffs/<sender>/<receiver>.md` (21 files) | path by type | shared | needs its own files | — |
| `report-defaults.ts`, `report-sync.ts`, inject hook `collectReportContext` | report row by agent name | shared | a fork of backend/frontend/mobile/infra/scribe/test gets no report seed (reviewer has none anyway) | ~20 |
| `channel-write-guard.ts` `CHANNEL_ONLY_AGENTS = ["reviewer","refactor"]`, used by `plugins/maestro/scripts/maestro-channel-write-guard.js` | hard-coded name | both confined | **`reviewer-cold` is NOT confined: it could write code.** The most serious gap | role lookup, ~10 |
| `handback-gate.ts` `DELIBERATELY_UNROUTED` | hard-coded `scribe` | — | `scribe-cold`'s partial hand-back refused | ~5 |
| `plugins/maestro/scripts/maestro-workflow-drift.cjs` `CORE_AGENTS` | hard-coded set | — | `reviewer-cold` counted as a builder (wrong drift seed) | ~5 |
| `builder-followup-routes.ts`, `seed.ts`, `detect.ts` | roles by name at seed / drift time | — | seed time only | — |
| `agent-runs.ts` `resumeTarget`, `agentRunsFromLog` (via `plugins/maestro/scripts/maestro-resume-target.cjs`) | latest `handoff` entry whose `origin` = type | ambiguous → null → cold start (039) | own runs only, resumable | needs instance in the log, ~20 |
| `resume-delivery.ts` (pending, expected, fallback, retire deliveries) | lane / origin by type | shared lane, wrong run's delivery | works | ~25 |
| `run-metrics.ts` `successOrder`, `buildRunRecord` | `order.indexOf(type)` | merged totals, wrong human-review position | separate agent | ~25 |
| `meeting-mode.ts`, `team-meeting.ts` | participants / owners by type | one participant | separate participant | ~15 |
| `config-validate.ts` `duplicateAgentTypes`, surfaced by `apps/maestro/src/main/ipc.ts`, `install.ts`, the renderer | reports duplicates per workflow | warning only, never blocks | no issue | delete |
| `plugins/maestro/scripts/maestro-inject-agent-context.js` | skills, routes, hints, lane read by `agent_type`; gap path hard-codes `scribe` | merged context | works (scribe forks excepted) | needs the instance at start |
| `plugins/maestro/scripts/maestro-subagent-log.js` | `dispatch.agent`, `handoff.origin` = type; scribe ack by name | told apart only by `agent_id` | scribe ack skipped for a fork | ~10 |
| `plugins/maestro/scripts/maestro-session-log.js` | tool lines carry `origin`, **no `agent_id`** | parallel runs indistinguishable | fine | ~3 |
| `plugins/maestro/scripts/maestro-handback-gate.js`, `maestro-task-status.cjs handoff-issues` | `routesFrom(…, agentType)` | merged routes | fine | — |
| `apps/maestro/src/renderer/src/components/workflow-canvas.tsx` `placedAgentTypes`, `instance-picker.tsx` | blocks a second placement, offers a fork | blocked | allowed | remove the block |
| `agent-fork.ts`, `agent-fork-record.ts`, `agent-sync.ts`, `discovery.ts` | fork record by fork name; `templateNameOf` recovers the template | — | syncs with its template; avatar/type/tag copied, report and handoff rows not. `forkAgent` refuses an agent that is already a project agent (this repo: `test`, `scribe`) | — |

## The pair the cold review collides on

If the cold review were a second `reviewer` instance:

- **Template**: `.claude/handoffs/backend/reviewer.md` (826 bytes) is the only `backend → reviewer`
  template, so the cold review would receive the builder's full payload protocol.
- **Lane**: `.claude/channels/reviewer/backend.1.md` is shared. The builder's notes for the regular
  reviewer are what the cold review would read.
- **Lane delivery at start**: the inject hook reads the lane by `agent_type`, so it injects it into
  both.
- **Resume**: `resumeTarget("reviewer")` sees two instances and returns null (cold start). That is safe,
  but it also stops the **regular** reviewer from ever being resumed on a loop-back.

As fork `reviewer-cold`, each of these resolves apart: its own templates (`backend/reviewer-cold.md`,
`reviewer-cold/backend.md`), its own lane (`reviewer-cold/backend.1.md`), lane delivery keyed by its own
type, and a resume that can only ever pick an earlier `reviewer-cold` run.

## Options

| | A. Renamed fork per extra step (recommended) | B. Every instance becomes a project agent; plugin agents become templates | C. Runtime instance keying |
| --- | --- | --- | --- |
| Instance identity at start | the agent type itself (`reviewer-cold`) | the agent type itself (type = instance name everywhere) | the orchestrator writes `instance: X` into the `Task` prompt and the hooks parse it back |
| 041's note | respected: nothing extra crosses the prompt | respected | **violates it**: the protocol 041 says it will get wrong silently |
| Two parallel subagents of one type | unchanged (still collide, as today); none planned | unchanged | still needs `agent_id` → instance mapping; prompt parsing doesn't fix lanes written before the stamp |
| Size | project: fork file + record, 2 handoff templates, maestro.json, re-render. Plugin: confine forks by their template's role (`channel-write-guard.ts`, `maestro-workflow-drift.cjs`), ~3 files, ~40 lines with tests, patch bump | ~15–20 files, ~400–700 lines: install materializes agents with records, every hard-coded role (8 places above) → template-name lookup, handoff/report seeds fall back to the template name, a migration for configs naming `maestro:<agent>`, uninstall cleanup. Removing `agents/` from the plugin changes its published surface | ~25 places, ~350 lines plus a protocol in the orchestrator template and every hook |
| Code / duplication | adds ~40 lines; adds one ~4 KB agent copy per extra step (kept in sync by agent-sync) | removes the `maestro:` vs bare resolution (722-byte dispatch bullet in the orchestrator, many `bareAgentName` calls), the canvas block and the duplicate validator; adds role lookup and the materialization; one agent copy per instance in every repo | adds code everywhere |
| Injected context | +1 agent description in the Agent listing (~150 chars), 2 small templates injected only on that route, ~3 HANDOFFS lines | plugin agents disappear from the listing of every project that hasn't installed Maestro (9 descriptions, 1,432 bytes); the orchestrator template loses the resolution prose; +1 description per extra instance | adds the instance protocol to the orchestrator and every dispatch |
| Older runtime | works (a fork is a distinct type), but an older channel guard does **not confine** `reviewer-cold` | works for agent types, but an older install still ships plugin agents and old role names; mixed state until re-install | silently merges both instances (041's four failures) |

**Recommendation: A now, B later as its own epic if wanted (chosen: A, see the end).** A is what 041 designed for, and it gets
the cold review working with one small plugin fix. B is the cleaner end state your question points at
(agents treated like the orchestrator template), but its value is removing the namespace duality and the
hard-coded roles, not enabling the cold review.

**Fallback D (if one agent cannot be placed twice):** a new read-only project agent `cold-reviewer`
(Read, Grep, Glob, Bash for `git diff`/`log`, Write), added to the channel guard's channel-only agents.
It has the same plugin fix size as A, but no sync with the reviewer template, so its instructions drift
from the reviewer's.

### Resume for the cold review under A

Backend's fix of a cold FAIL reaches `reviewer-cold` on a condition edge, so the orchestrator
**resumes** the earlier `reviewer-cold` run ("resume backwards"). Nothing can force one step never to
resume. That run's context only ever held the slim cold lane and its own findings, never the builder's
payload, so a self-resume keeps the cold property. 346 says "always starts fresh": either accept the
self-resume (it can check its own findings), or add a per-step `fresh` flag (~20 lines in `agent-runs.ts`
and the renderer).

## The guard-diff check

It runs **after the manager review's `on-track` verdict**. The orchestrator runs
`node scripts/guard-diff-check.mjs <base>..HEAD`, which prints `cold-review` or `skip`, and takes the edge
it names. The edge labels name the command, so the decision is the script's, not the builder's.

| | (a) project-only script (recommended) | (b) generic plugin feature |
| --- | --- | --- |
| Where | `scripts/guard-diff-check.mjs` (root `scripts/`, outside the `.claude/scripts` mirrors) + `.claude/skills/guard-design/guarded-files.txt` | a `when: { diff_matches: <list path> }` on an edge in maestro.json; plugin `maestro-diff-match.cjs`; rendered into STEPS |
| Size | 2 files, ~40 lines + a test | ~6 files (contracts, validator, renderer, canvas edge editor, script, template), ~150 lines, patch bump |
| Code / injected text | adds a project script; ~1 HANDOFFS line | adds generic code; adds a rendered instruction to every project with such an edge |
| Older runtime | n/a (project script) | ignores the field: the edge becomes a plain prose condition, a silent downgrade |
| List owner | whoever changes a guard updates the list in the same task, and the guard-design skill says so. Note: `.claude/skills/` is write-denied in the sandbox, so a list edit there needs the user's hand. | the project, through the path the config names |

## Why not the same agent twice (asked by the user)

The start hook gets only `{ agent_type, agent_id }`. Two `reviewer` steps both arrive as `reviewer`, so
the hook injects the same lane (the builder's notes) into both, and routes, resume and logs merge. Telling
them apart needs the step name in the `Task` prompt, parsed back by every hook (041's warning). A mapping
fixed at workflow selection ("1st reviewer = cold") breaks on a skipped conditional step and on every
loop-back. Reading the live plan's next pending step would follow loop-backs, but depends on the plan
being marked before every dispatch; it is split out as its own sizing task (347, coded plan).

An extra fork costs ~35 tokens (one Agent-listing description) per session, ~3 HANDOFFS lines in the
orchestrator, and its 4 KB body only inside its own subagent. The cold review's real cost, one subagent
run, is the same under every option.

## User's choice (2026-12-18)

- **Option A, renamed fork.** The cold review is a project fork `reviewer-cold` of the plugin `reviewer`
  (created through the fork path, so it has a provenance record and syncs with its template), placed as
  an instance named `reviewer-cold`. Plugin patch: the channel write guard (and the workflow drift
  script's core-agent set) recognise a fork by its template's name, so `reviewer-cold` is channel-only
  like `reviewer`.
- **Self-resume allowed.** Backend's fix of a cold FAIL may resume the earlier `reviewer-cold` run; it
  never resumes the regular reviewer, whose context holds the builder's payload. No `fresh` flag.
- **Guard-diff check, option (a).** `scripts/guard-diff-check.mjs` reading
  `.claude/skills/guard-design/guarded-files.txt`; the task that changes a guard updates the list, and
  the guard-design skill says so. Writing under `.claude/skills/` needs the user's hand in a sandboxed
  session.
- Option B (agents as templates) is not pursued now. The coded-plan idea goes to a new sizing task, 347.
