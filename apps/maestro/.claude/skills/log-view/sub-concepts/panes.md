# The three panes

All three render the same `instances` array and `activeInstance` for whichever tab is selected; none of
them knows a tab bar exists above them. Clicking a step in any pane selects it in all three.

## Left pane — step list (`session-log-cards.tsx`)

A thin vertical list of step names with status icons (180px by default, drag-resizable via
`usePanelResize`). Each row:

- **Status icon** (from `@phosphor-icons/react`):
  - `"success"` → `CheckCircleIcon` in `text-maestro-success`
  - `"condition"` → `XCircleIcon` in `text-maestro-danger`
  - `"unknown"` → `WarningIcon` in `text-maestro-warning`
  - `"transition"` → hollow `CircleIcon` in `text-maestro-muted` (neutral — a non-workflow boundary, not an error)
  - Main Session (`status: null`) → `CheckCircleIcon` in `text-maestro-success` (default)
- **Click** → `onSelect(id)` → `setActiveId(id)` + `scrollIntoView` on the matching center-pane section.
- **Active step** → `font-medium` + a `border-b-2` underline colored by status (green/red/yellow).
- **Skills badge** (right-aligned, only when `inst.skillsTriage` is set) → compact `<loaded>` in
  `text-maestro-success`, `/<skipped>` in `text-maestro-warning`, and `/<unaccounted>` in `text-maestro-danger`. Lets you scan which steps
  skipped or silently dropped skills without opening each detail panel.
- **Delivery count** (`037`) → a `TrayIcon` + `receivedCount(inst)` when non-zero, the same
  at-a-glance class of signal as the skills badge. `receivedCount` (`utils/session-log.ts`, `112`) is
  `delivered` minus `via:"ack"` entries, which record a gap acknowledgement, not a delivery. The step
  list's "N delivered" uses it too.

- **Context badge** (`ContextUsageBadge`, `context-usage.tsx`) → `~NN%` from the instance's latest
  stamped `ctx_pct`; muted below 75%, `text-maestro-warning` from 75%, `text-maestro-danger` from 90%. Renders nothing when no entry carries `ctx_pct`.

## Center pane — framed log (`session-log-view.tsx`)

A header row ("Agents Flow" + a `● live` / `reconnecting…` indicator; the empty state reads `connecting…`) above a scrollable body of per-instance sections. Each
section is wrapped in a **rounded bordered frame** (`border rounded-lg p-4`):

- **Click** anywhere in the frame → `onSelect(id)` → selects the step across all panes.
- **Selected frame** → `border-2` colored by status: `border-maestro-success-strong` / `border-maestro-danger-strong` /
  `border-maestro-warning-strong` / `border-maestro-strong` (transition, neutral).
- **Default frame** → `border border-maestro`.
- Content: humanized log lines via `humanizeLog(entry)`.
- **Section header** shows the `displayName` and, when `inst.skillsTriage` is set, a
  `<N> loaded · <N> skipped · <N> unaccounted` badge (green / yellow / red — each segment shown only
  when non-zero). It also shows a delivery count (`037`), the same value as the left pane's badge.

## Right pane — detail panel (`session-log-detail.tsx`)

Shows the selected instance's data in sections:

- **Header:** "Logs: {displayName}"
- **Context line** (`ContextUsageLine`, under the header): "Backend · ~62% of 200k (approx.)". Approximate
  because parallel subagents share one `transcript_path` (see `core/session-usage.ts`).
- **Input:** the instance's `input` field — the full spawning message sent by the main session —
  followed by each entry in `inst.delivered` (`037`), rendered as "Delivered from @`<sender>`" plus a
  "channel" badge ("channel · resume" for a `via:"resume"` delivery, `088`; a `via:"ack"` entry, `112`, reads "Acknowledged gap report from @`<sender>`" with a "gap · acknowledged" badge) and the content verbatim in a `<pre>` block, in log order. Renders nothing extra when
  `delivered` is empty; shows "No input captured" whenever `input` is null (main_session instances, or no
  dispatch entry) — even if deliveries are listed beneath it.
- **Process:** the humanized log lines (same content as the center pane section for this step).
- **Skills Triage:** (only when `instance.skillsTriage` is set) **Loaded** render as green chips;
  **Unaccounted** (`unaccountedSkills(instance)`) render as red chips; **Skipped** render as
  `id — reason`, with the skipped id of a hollow reason (`< 8` chars) colored `text-maestro-warning`. Hollow reasons surface lazy
  _explicit_ skips; red unaccounted chips surface skills the agent dropped _silently_. See
  `log-entry-schema.md` for how the two sides of that diff are produced.
- **Output:** the instance's `output` field — the agent's full final message including the HANDOFF line.
  Shows "No output captured" for main_session or when no handoff entry exists.
- When no step is selected, shows "Select a step to view details".

## Things that bite

- **Context usage is `ctx_pct`/`ctx_model` on entries, and step-gate entries have none.**
  `latestContextUsage(entries, origin?)` (`utils/session-log.ts`) scans backwards and skips entries
  without a finite `ctx_pct` — never treat missing as 0%. Claude Code's `<synthetic>` placeholder lines are skipped when stamping (`404`), so a stamp is the last real reading; a transcript of only placeholders stamps nothing. The window size comes from
  `contextWindowFor` in `core/text.ts` (moved out of `session-usage.ts`, which imports fs and can't
  reach the renderer; `session-usage.ts` re-exports it). `formatTokenWindow` renders "200k"/"1M".

- **Large messages in `input`/`output`.** A spawning message that includes injected skills + handoff
  templates can be several kilobytes. The right detail panel sections are scrollable. The JSONL file
  stores the full messages; that's intentional for debugging fidelity.
- **Status colors.** "unknown" status (subagent with no parseable HANDOFF line) uses the palette's
  warning tokens, alongside success and danger. They come from `packages/styles/theme.inputs.css`, and
  both modes are generated.
