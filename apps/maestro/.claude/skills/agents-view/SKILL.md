---
name: agents-view
description: "How the desktop app's /agents view works: three-pane shell, Project/Global split, one edit session saving to eight paths, forking global agents, skill chips, avatar editor, Interactions and Content tabs. Use when changing the agents page, or a save, lock, fork or handoff editor misbehaves."
metadata:
  type: concept-skill
  version: "1.23"
  last-update: 50649fc9ce64ef43edb0ebc6c34426e53fe7791a
  cleaned-size: 12231
  cleaned-sub-size: 11311
---

# Agents View

The `/agents` route (`src/renderer/src/routes/agents.tsx`) browses the subagents a project can
dispatch and edits an agent's properties, prompts and cosmetic avatar in place. Unlike
`workflow-view` and `rule-view` it does **not** own one slice of one file: an "agent" here is
assembled from the separate stores and files in the save table below. Everything else follows from that.

## Layout

`TopNav` over three panes: agent list (292px) | card + footer (flex, min 560px), fork review below |
Interactions pane (400px, drag its left edge 280–720). Both side panes collapse to their header row.

- **List**: two sections, **Project** (`source === "project"`) and **Global** (everything else), each
  shown only when non-empty. `discoverAgents` runs `dedupeById` over project → user → bundled →
  plugins (first wins), so an agent appears once, and a same-name fork moves its row from Global to
  Project on the next refresh.
- **One horizontal scroller wraps the nav _and_ the pane row** (inner `min-width: 1120px`), so chrome
  and content scroll together. No breakpoints: a desktop window has a floor, not a set of layouts.
- **Everything on the page reads the open project**; only the nav's folder button changes it. Don't add
  a page-local project picker: `reports.get` resolves against `currentRoot()`, so a list fetched for
  another root would describe a different project.

## One edit session, eight write paths

Any pencil or Edit button clones the agent into a **draft** via `cloneDraft(base)`, which deep-copies
`layers`, `skills` **and** `handoffs`; a shallow spread would edit `base` and make Cancel a no-op.
**Nothing touches disk until Save**, which fans out to the channel that owns each field:

| Field | Channel | Destination |
| --- | --- | --- |
| report | `report:save` | `.claude/reports/<agent>.md`, a **project override** keyed by the agent's own name |
| handoffs | `handoff:save`, once per edited route | `.claude/handoffs/<sender>/<receiver>.md`, a project override; **drops that pair's `syncedFrom`** |
| avatar | `avatar:set` | `~/.claude/maestro-avatars.sqlite`, global or this project's row |
| type | `template:agent-types:save` | `~/.claude/maestro-agent-types.sqlite`, same |
| project tag | `template:agent-project-tags:save` | `~/.claude/maestro-agent-project-tags.sqlite`, same |
| description | `agent:describe` | **the agent's own `.md` frontmatter** |
| content | `agent:content:save` | **the same `.md`'s body** |
| skills | `config:save` (workflows slice) | `.claude/maestro.json`'s `workflow_instances` |

- Each write runs only when its field changed. There is no transaction: **failures are collected per
  field**, and a partial failure toasts what failed and **stays in edit mode**.
- **Avatar, type and tag writes are scoped by the agent's tier (`030`).** `handleSave()` passes
  `projectScoped = agent?.source === "project"` to all three: a project-tier agent writes this
  project's row (same-named agents in two projects don't collide), any other tier writes the one shared
  global row. Mechanism: [`global-stores`](../global-stores/SKILL.md), "Keyed by project".
- **Description and content are file writes, not stores**, because Claude Code itself reads them: see
  `global-stores`, "The exception: a description is not a store".
- **The skills write re-reads the config first**, since the workflows canvas may have saved in between:
  see `maestro-config-model`'s read-before-write rule.
- Content and handoff write details: [`interactions-pane`](sub-concepts/interactions-pane.md).

## Data in

`refresh()` fans out its bulk reads in parallel, and re-runs on every project change, after every save,
and on every router invalidation (including an outside edit to `maestro.json`: the effect depends on
`loaderResult`).

- `agentTypes.list`, `agentProjectTags.list` and `avatar.list` always pass `true`: the merged (global ∪
  open project) view, whichever agent is selected.
- `avatar.list` is one bulk read because the list draws a thumb per row; `avatar:get` per agent would be
  one sqlite open per row.
- `agents.sync()` (which forks are behind their template, `031`) is also called by
  `install-context.tsx`'s `refresh()` as `InstallContextValue.agentSync`, for `/maestro`'s count. Both
  call sites swallow a failure: a fork check that throws must not stop the page from loading.

**Three things are refetched per selection, in one `Promise.all`**: `reports.get`, `handoffs.routes`
and `agents.content`. `handoff:routes` is deliberately **one** call for every row: the graph walk
(`handoff-routes.ts`) is not renderer-safe, and a fan-out would reopen the global sqlite store per row.
Each failed read toasts and falls back on its own (`NO_REPORT` / `NO_ROUTES` / `NO_CONTENT`).

## Skills are the instance's, not the agent's

The chips come from the first `workflow_instances` entry whose `agent` matches, flattened out of its two
lists. `AgentSkill.mode` is **tri-state**:

| `mode` | Means | On save |
| --- | --- | --- |
| `"loaded"` | the SubagentStart hook injects it before the agent works | in `loaded_skills` |
| `"referenced"` | offered, loaded only if the task needs it | in `referenced_skills` |
| `null` | unticked but still on screen, so it is reversible before Save | dropped from **both** lists |

- **Keep the loaded/ref toggle in each chip**: a chip showing only "attached" would let a save silently
  demote every loaded skill to referenced.
- A freshly ticked or added chip defaults to **referenced**, like `instance-skill-picker.tsx`: loading
  costs context on every run.
- `+` attaches the next unused entry of `config.skills_available`, so an instance never holds a skill
  outside the project's available set.
- **Read-only** when `skillsEditable` is false: no instance in this project's workflow, a `seeded` config
  (no `maestro.json` on disk; writing would materialise a starter config as a side effect), or
  `data:workflows` failed to load. The footer note explains the first two, not the third.
- `SkillRefMark` (`091`) is an advisory amber label for an id in the dangling-skill report. It never
  disables or removes the chip.

## Sub-concepts

- [`avatar-block`](sub-concepts/avatar-block.md): the card's tabs-and-arrows avatar editor, eyes/hair
  recolor, and why it replaces `avatar-picker.tsx` on this page only.
- [`interactions-pane`](sub-concepts/interactions-pane.md): the right pane's Interactions tab (resolved
  report plus one editor per outgoing handoff route) and Content tab, and their write paths.
- [`forking-a-global-agent`](sub-concepts/forking-a-global-agent.md): the Copy button, same-name vs.
  renamed forks, the `agent-forks.json` record, and the fork review below the card.

## Generated step agents (`351`)

A named step's generated agent (`<base>--<step>`) gets no row of its own (`generatedNames` in
`agents.tsx`). The base's row shows `also at: <step>`, and `generatedBases` resolves the base's avatar,
type and tag onto the step. Edit the base: the generated copy is rewritten on the next save.

## Things that bite

- **`CARD_MIN_HEIGHT` (627) is measured, not a round number.** It keeps the card the same height in view
  and edit mode so Edit doesn't reflow the page. If you change edit-mode card content, **re-measure and
  update it** with the `test-maestro` skill's CDP harness.
- **Measuring it by setting `card.style.minHeight = ""` deletes React's own inline declaration** until
  the next render, so later measurements in the same probe silently lose the floor. Save the previous
  inline value and restore *that*.
- **The edit-mode explanation lives in the _footer_, outside the card**: it varies by agent, so in-card
  it would make the card's height vary too.
- **Description and content are editable for `project`-tier agents only (`029`)**:
  `EDITABLE_AGENT_SOURCES` in `contracts.ts`, a value export because the renderer decides from
  `DiscoveredDefinition.source` with no round trip. The explanation exists as **three hand-written
  strings that can drift**: the server-side refusal `describeUneditableSource`
  (`agent-descriptions.ts`), and `footerNote` and `contentNote` (`agents.tsx`). The renderer can only
  import `contracts`/`text` from `src/core`, so if you change one, check all three. For a `user`-tier
  agent say it is machine-wide and point at forking, never that it was "created" somewhere.
- **A pencil on an _unselected_ row cannot build the draft immediately**: that agent's data is still in
  flight, and an inline clone would carry the previous agent's report. `startEdit` sets `selected` plus
  `pendingEdit`, and an effect builds the draft from `base`.
- **List descriptions are truncated in JS (`clampText`), not `-webkit-line-clamp`**, which loses its
  ellipsis as a flex child and varies by Chromium build. The full text goes in `title`.
- **`PANE_SURFACES` mixes `--pane` and `--sunken` from tokens with `color-mix()`** so they follow the
  theme. When asserting on them: the result serialises as `color(srgb r g b)` with 0..1 channels,
  **not** `rgb()`.
- **The right pane's drag writes width straight to the DOM and tells React only on mouseup**; a
  `setState` per `mousemove` re-renders the card, the list and every canvas.
- **`components/tabs/discovered-definitions.tsx` is `/skills`' list, not this page's.** Don't widen it to
  serve both: a skill has no avatar and no per-row pencil.

## Files

| File | Role |
| --- | --- |
| `src/renderer/src/routes/agents.tsx` | State, the draft, the eight-way save, the round trips |
| `src/renderer/src/components/agents/agent-shared.ts` | `AgentDraft`, `AgentSkill`, constants, `clampText`, `cycleOption`, `PANE_SURFACES`, shared classes |
| `src/renderer/src/components/agents/agent-list.tsx` | Left pane, with the `/create-subagent` link |
| `src/renderer/src/components/agents/agent-card.tsx` | Card, Edit/Cancel/Save footer, fork controls |
| `src/renderer/src/components/agents/agent-avatar-block.tsx` | Avatar frame (both modes) and editor |
| `src/renderer/src/components/agents/interactions-pane.tsx` | Right pane, both tabs, resize handle |
| `src/renderer/src/components/agents/agent-fork-review.tsx` | Fork review block |
| `src/renderer/src/components/avatar/avatar-canvas.tsx` | Composites the layers |
| `src/renderer/src/utils/avatar.ts` | Default and random layers, native colours; no IPC |
| `src/core/handoffs.ts` | `resolvedRoutesFrom` (the pane's read), `saveProjectHandoffOverride` (its write) |
| `src/core/agent-descriptions.ts` | Description and content: file resolution, read, rewrite, refusals |
| `src/core/agent-fork.ts` | `forkAgent`, `copyAgentAttributeRows`; re-exports `agent-fork-record.ts` |
| `src/core/agent-fork-record.ts` | Fork record and hashing, kept apart so no sqlite reaches the generated bundle |
| `src/core/sync-decision.ts` | `decideSync`, the `fs`-free rule shared with `report-sync.ts` |
| `src/core/agent-sync.ts` | `computeAgentSync` (read-only), `applyAgentSync` (the only writer) |
| `src/core/diff.ts` | LCS diff; past `MAX_LINES = 4000` falls back to a whole-file replace |
| `test/core/{agent-descriptions,agent-fork,agent-sync,sync-decision}.test.ts` | Rewrite refusals and byte-identical body; fork refusals; compute writes nothing; the decision branch table |

## Relationships

- [`agent-fork-sync`](../agent-fork-sync/SKILL.md): the mechanism behind the fork review.
- [`global-stores`](../global-stores/SKILL.md): the stores behind the save table, and the
  `copyAgentAttributeRows` rows a renamed fork copies.
- [`maestro-config-model`](../maestro-config-model/SKILL.md): the workflows slice this page also writes.
- [`workflow-view`](../workflow-view/SKILL.md): that slice's other writer, where `loaded_skills` /
  `referenced_skills` are normally edited.
- [`create-skills-architecture`](../create-skills-architecture/SKILL.md): the `/create-subagent` flow
  behind "+ New agent".
- [`test-maestro`](../test-maestro/SKILL.md): how to re-measure the card.
- [`plugin-libs-parity`](../plugin-libs-parity/SKILL.md): the `maestro-agent-sync` bundle, the reason the
  fork record left `agent-fork.ts`.
- `updating-maestro` (repo root `.claude/skills`): why a plugin-tier fork is correctly checked by version
  string alone.
