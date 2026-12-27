# Log entry schema and the derived `Instance`

## `SessionLogEntry` — one line of `log.jsonl`

Typed and commented in `apps/maestro/src/core/contracts.ts` (re-exported by `src/shared/ipc.ts`). Every
line has `{ ts, origin, log }`: `origin` is `"main_session"` or an agent_type, `log` a readable one-liner.
The rest depends on `kind`:

| `kind` | Written at | Fields |
| --- | --- | --- |
| absent | PreToolUse | none: a plain tool call |
| `dispatch` | SubagentStart | `agent`, `agent_id`, `input` (full spawning message), `offered_skills? {loaded[], referenced[]}` |
| `handoff` | SubagentStop with an `agent_type` | `agent_id` (same as its dispatch), `status` `success\|condition\|unknown`, `label` (null for success), `output` (full final message), `handoff_issue?` (`108`) |
| `transition` | SubagentStop with NO `agent_type` | `output`; `origin` is `"transition"` |
| `channel_delivery` | SubagentStart, or SubagentStop when `via` is set | `agent_id` (the RECEIVER's, not a fresh id), `sender`, `receiver`, `content` (verbatim, stamp stripped), `via?` `"resume"` (`088`) or `"ack"` (`112`, an acknowledgement, not a delivery) |
| `phase` | a pre-coding orchestration marker | `phase`, e.g. `step1_gates` |
| `interim_settled` | `handoff-issues` command (`169`) | `agent`, `agent_id`, `stop_ts`, `settled_as` `missing\|late_handback`, `label`, `handoff_issue?` |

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
- `skillsTriage`: parsed `{ loaded[], skipped[{id,reason}] }`, or null.
- `offeredSkills`: from the dispatch entry, or null.
- `delivered`: `ChannelDelivery[]` (`{ sender, receiver, agent_id, content, via? }`), `[]` rather than omitted.

## The skills-triage audit

- `parseSkillsTriage` reads the `skillsTriage` field of the last fenced ` ```json ` block in `output`, which
  every skill-receiving agent emits in its final report. Any parse or shape failure yields `null` and the
  section is omitted.
- `offeredSkills` is the other side: what the SubagentStart hook actually surfaced.
- `unaccountedSkills(inst)` = offered but in neither `loaded` nor `skipped`, i.e. **silently dropped**. It
  returns `[]` unless both sides are present. A hollow *reason* flags a lazy skip; this catches a skill the
  report omitted, so the triage is audited rather than self-reported.
