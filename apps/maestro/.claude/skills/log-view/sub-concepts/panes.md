# The three panes

All three render the open session's `instances` and `activeInstance`; none knows which chat view or tab holds them. Side
panes resize through `usePanelResize` (left 180px default, 140-400; right 320px default, 240-1120).

Status colors (tokens in `packages/styles/theme.inputs.css`, both modes generated):

| `status` | Left icon | Icon token | Selected center frame |
| --- | --- | --- | --- |
| `success` | `CheckCircleIcon` | `text-maestro-success` | `border-maestro-success-strong` |
| `null` (main session) | `CheckCircleIcon` | `text-maestro-success` | |
| `condition` | `XCircleIcon` | `text-maestro-danger` | `border-maestro-danger-strong` |
| `unknown` | `WarningIcon` | `text-maestro-warning` | `border-maestro-warning-strong` |
| `transition` | hollow `CircleIcon` | `text-maestro-muted` | `border-maestro-strong` |

## Left — step list (`session-log-cards.tsx`)

- Click → `setActiveId(id)` + `scrollIntoView` on the matching center section. The active step gets a
  status-colored underline.
- **Skills badge** (only with `loadedSkills`): `<loaded>` green, `/<not loaded>` yellow; `?` yellow when `unknown`.
- **Delivery count** (`037`): `TrayIcon` + `receivedCount(inst)` when non-zero. That is `delivered` minus
  `via:"ack"` entries, which are acknowledgements (`112`).
- **Context badge** (`ContextUsageBadge`): `~NN%` from the latest stamped `ctx_pct`; warning from 75%,
  danger from 90%. Nothing when no entry carries `ctx_pct`.

## Center — framed log (`session-log-view.tsx`)

Header "Agents Flow" + `● live` / `reconnecting…` (`connecting…` in the empty state), then one bordered
frame per instance; clicking a frame selects the step. The section header shows `displayName`, a
`<N> loaded · <N> not loaded` badge (non-zero parts only; `skills unknown` when the transcript could not be read) and the delivery count. The body is
`humanizeLog` lines.

**Interim-settled row** (`174`): `interimSettledRow` builds it and `logRows` feeds it to both the center and
right panes, in the **Main Session** section, not on the agent's card. It shows `@agent`, `run <agent_id>`,
`stop_ts` as "stopped", `ts` as "settled", and `missing hand-off` (danger) or `late hand-back` (success) with
`HANDOFF: <label|none>`. A `handoff_issue` is listed under it and turns it red. An unknown `settled_as`
falls back to a plain `humanizeLog` line.

## Right — detail (`session-log-detail.tsx`)

- **Header** "Logs: {displayName}", then `ContextUsageLine`: "Backend · ~62% of 200k (approx.)".
  Approximate because parallel subagents share one `transcript_path` (`core/session-usage.ts`).
- **Input**: the spawning message, or "No input captured" when null (even with deliveries beneath). Then each
  `delivered` entry in log order, content verbatim: "Delivered from @`<sender>`" with a "channel" badge
  ("channel · resume" for `via:"resume"`), or "Acknowledged gap report from @`<sender>`" with
  "gap · acknowledged" for `via:"ack"`.
- **Process**: the same lines as the center section.
- **Skills** (only with `loadedSkills`): loaded as green chips; offered but not loaded as warning chips under "Offered, not loaded"; `Unknown: the run's transcript could not be read.` when `unknown`.
- **Output**: the full final message including the HANDOFF line, else "No output captured".

`input`/`output` can be several kilobytes (injected skills, handoff templates). The log stores them whole on
purpose; the sections scroll.

## Context usage trap

`latestContextUsage(entries, origin?)` scans backwards and skips entries without a finite `ctx_pct`
(step-gate entries have none): never treat missing as 0%. `<synthetic>` placeholder transcript lines are
skipped when stamping (`404`), so a transcript of only placeholders stamps nothing. The window size comes
from `contextWindowFor` in `core/text.ts`, not `session-usage.ts`, which imports fs and can't reach the
renderer.
