# Deriving instances and correlating by `agent_id`

`buildInstances` (`src/renderer/src/utils/session-log.ts`, pure) walks entries in order and starts a **new
segment whenever `origin` changes**. `input`, `offeredSkills` and `delivered` are then attached by
`agent_id` **bounded by position in the log** (`042`), because segment membership gets them wrong.

## Segmentation

- The same agent after a main-session interlude is a **separate step**. A cold run has a fresh `agent_id`;
  a **resumed** run (`SendMessage` to an agent with a completed run this session, `039`) shares the
  `agent_id` of the run it resumed, so one id has two `dispatch`/`handoff` pairs.
- **A `channel_delivery` never starts a segment (`088`)** unless there is no current one. Its `origin` is
  always `"main_session"`, and a `via:"resume"` one is logged just before the run's handoff: segmenting on
  it would split the resumed card into a status-less half and a lone handoff card.
- The main session yields several "Main Session" steps when subagents interleave.
- Parallel subagents would fragment into many steps, but Maestro runs agents sequentially; `agent_id`
  keeps input and output paired even then.

`status`, `label` and `output` come from the segment's last `handoff` entry (matching `origin`); a
`transition` entry sets `status:"transition"` and keeps its message as `output`.

**A late hand-back updates an earlier card (`457`).** An `interim_settled` entry with
`settled_as:"late_handback"` sets `status` and `label` (never `output`) on the card of that `agent_id`'s
latest stop, only when the stop that card shows is that agent's and is `interim: true`: a later real handoff
wins. The status is `handoffStatus(label, handoff_issue)` (`core/text.ts`): the issue's `edge` counts before
the label; `success` is success, any other label `condition`, none `unknown`.

## The `(p, h)` window

- `h` = the segment's own handoff index. With no handoff (in-flight or killed agent), the end of THAT
  SEGMENT, not `entries.length`: otherwise a killed agent's card would claim the dispatch of a later run
  of the same type.
- `p` = the nearest earlier handoff for the same `agent_id`, `-1` when none.
- `input`/`offeredSkills` come from the *latest* `dispatch` for that `agent_id` with index in `(p, h)`.

Fallback when the handoff has no `agent_id`, or there is no handoff: match a `dispatch` by `agent` type
over the same window, with `p` from `lastEndByOrigin` (end of the previous segment with that `origin`).

Without the window, a resumed run's two cards both show the last run's `input`/`offeredSkills` and every
delivery under that id. The log is append-only, so file order already holds the run boundary: no run
counter or other hook state is needed.

## Deliveries use the same window (`037`)

`channel_delivery` entries are grouped up front into a `Map<agent_id, {index, delivery}[]>`. Each
non-main-session instance looks up the SAME id that resolved its `input`, filtered to its own `(p, h)`
window, so a delivery between two runs of a resumed agent lands on the later card only. An `agent_id`
matching no instance is on no card.

`via` is carried onto the `ChannelDelivery`: `"resume"` lands on the resumed card, `"ack"` (`112`) on the
acknowledging scribe's card, where `receivedCount` leaves it out of the badges.

## Things that bite

- **A delivery's `origin` says nothing about who received it.** If one is missing from its card, check that
  its `agent_id` matches the instance's `handoff?.agent_id ?? dispatch?.agent_id` before suspecting the
  render layer.
- **`humanizeLog` returns `null` for bare `Agent`/`Task(...)` lines on purpose**: the `dispatch` entry
  covers the same event. `session-log-view.tsx` filters the nulls. Do not "fix" them.
- **`session-log.ts` must stay node-free** (renderer code). `test/isolation.test.ts` fails on a `node:`
  builtin, a `@repo/claude-fs` import, or an import of the `src/core/index.ts` **barrel** outside
  `src/main/` (it re-exports `fs` and `child_process`); type-only imports name `src/core/contracts.ts`.
