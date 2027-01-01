# Log entry schema and the derived `Instance`

## `SessionLogEntry` — one line of `log.jsonl`

Typed and commented in `apps/maestro/src/core/contracts.ts` (re-exported by `src/shared/ipc.ts`). Every
line has `{ ts, origin, log }`: `origin` is `"main_session"` or an agent_type, `log` a readable one-liner.
The rest depends on `kind`:

| `kind` | Written at | Fields |
| --- | --- | --- |
| absent | PreToolUse | none: a plain tool call |
| `dispatch` | SubagentStart | `agent`, `agent_id`, `input` (full spawning message), `offered_skills? {loaded[], referenced[]}` |
| `handoff` | SubagentStop with an `agent_type` | `agent_id` (same as its dispatch), `status` `success\|condition\|unknown`, `label` (null for success), `output` (full final message), `loaded_skills?` (`425`, `string[]` or `"unknown"`), `handoff_issue?` (`108`) |
| `transition` | SubagentStop with NO `agent_type` | `output`; `origin` is `"transition"` |
| `channel_delivery` | SubagentStart, or SubagentStop when `via` is set | `agent_id` (the RECEIVER's, not a fresh id), `sender`, `receiver`, `content` (verbatim, stamp stripped), `via?` `"resume"` (`088`) or `"ack"` (`112`, an acknowledgement, not a delivery) |
| `phase` | a pre-coding orchestration marker | `phase`, e.g. `step1_gates` |
| `interim_settled` | an interim stop settled by `maestro-task-status.cjs` (`169`) | `agent`, `agent_id`, `stop_ts`, `settled_as` `missing\|late_handback`, `label`, `verdict?` (`457`, late hand-back only: `"SUCCESS"`, `"FAIL"` or null when it states none; absent in older logs), `handoff_issue?` |

- `handoff_issue` may carry `files`, `edge` (the edge a near-miss label was routed by), `candidates` (the
  edges an ambiguous label fits) and `non_blocking: true` (`457`: reported, but the route goes on).
- Any entry may carry `ctx_pct` / `ctx_model` (best-effort context fill). **Absent = unknown, never 0.**
- `dispatch`, `channel_delivery` and `interim_settled` have `origin: "main_session"`; only `agent_id` ties
  them to an agent.
- The hooks also write fields the interface does **not** type: `meeting: true` / `owner_run: true`
  (`083`/`087`), and `interim: true` / `settles_in_log: true` on handoffs (see `hook-writers.md`).
- Old logs with only tool calls still parse and display.

## `Instance` — the derived client model

One card, built by `buildInstances` (`src/renderer/src/utils/session-log.ts`, where the type is commented;
rules in `instance-correlation.md`):

- `id`: position in the list, the stable key for all three panes. `startIndex`: index of its first entry.
- `status`: a handoff status, `"transition"`, or `null` (main session, or no handoff seen).
- `label`, `input`, `output`: null when absent.
- `loadedSkills`: the handoff's `loaded_skills` (`string[]`, or `"unknown"`); for an old log, the `loaded` list of the JSON report's `skillsTriage` (`parseSkillsTriage`); null when neither exists.
- `offeredSkills`: from the dispatch entry, or null.
- `delivered`: `ChannelDelivery[]` (`{ sender, receiver, agent_id, content, via? }`), `[]` rather than omitted.

## The loaded-skills field (`425`)

- `loaded_skills` on a handoff entry is written by the SubagentStop hook from the run's own transcript (`core/loaded-skills.ts`): a `Skill` call, a read of an offered `SKILL.md`, or a read inside a Code Mode snippet. A call that errored is not counted. A resumed run lists what its earlier stops loaded.
- `"unknown"` when the transcript cannot be read or is not complete yet. It is never an empty list, which would say the agent loaded nothing.
- `notLoadedSkills(inst)` = offered (`offeredSkills`) but not loaded. It returns `[]` unless both sides are present.
- Old logs have no `loaded_skills`; the view falls back to the JSON report's `skillsTriage` (`parseSkillsTriage`). Reasons for skipping a skill are no longer collected.
