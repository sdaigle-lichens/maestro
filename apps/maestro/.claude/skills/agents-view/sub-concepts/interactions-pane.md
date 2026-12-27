# The Interactions pane (`034`)

The right pane of [`agents-view`](../SKILL.md): two tabs, **Interactions** (default) and **Content**,
sharing the card's one edit session. **The pane has no Save of its own**: every pencil starts the card's
session, and the card's Save and Cancel cover it all. Tab state is local to `interactions-pane.tsx`
because it has no bearing on that session.

## The Interactions tab

A list of header + body pairs: the agent's resolved report first ("Main Session"), then **one entry per
outgoing handoff route** the project's workflow graph wires. `agents.tsx` holds them as
`routes: ResolvedHandoffRoute[]`; the draft mirrors the bodies in `AgentDraft.handoffs`, keyed by
`"<sender>/<receiver>"`.

- A header reads `→ receiver`, plus ` · <label>` when the edge isn't the success edge. Each editor
  auto-grows: the pane scrolls, the boxes don't. The read-only body is capped at 320px and faded.
- **Entries are keyed by PAIR, not by edge.** `backend → test` in `default` and in `tdd` is one file and
  one row, so editing either changes both. That is why the editor lives here and not on a `/workflows`
  edge, where it would imply it edited that edge's payload alone.
- **Every entry names the tier its body came from** (`HANDOFF_TIER`): `project`, `global`, `seed`
  (shipped by Maestro) or `none` ("No protocol configured"). `none` is the point of the list: a wired
  route with no template at any tier is a real gap, visible here instead of silent.
- **A route whose edge reaches no agent** (`receiver: null`, `handoffId: null`, `source: "none"`) keeps
  its place and renders **read-only**: there is no pair to key a template on.
- **Each entry with a receiver names its lane file**,
  `.claude/channels/<scope>/<receiver>/<sender>.<round>.md`. A label only: the editor edits the
  `handoff_details` *template*, and nothing here reads or writes the channel file. `<scope>` (`144`:
  `task-<NNN>` or `session-<id8>`) and `<round>` (`361`: round 1 is `.1.md`) stay literal placeholders,
  because they come from a session the app doesn't have.

**The handoff write is the only one of the eight that is a list.** `handleSave()` loops `d.handoffs`,
skips every body equal to `base.handoffs[id]`, and records a failure as `handoff <id>: <error>`. It is not
batched into one call because each write is its own file and a partial failure must name the route. After
any successful write the route list is **re-read**, not patched locally: the write drops `syncedFrom` and
moves the resolved *source*, so the tier label must change and only main knows to what.

Test hooks: `interactions-tabs`, `interactions-tab-<name>`, `interactions-list` (with
`data-routes="<n>"`, present only on its tab), `interaction-<sender>/<receiver>`, `agent-content`,
`agent-content-editor`.

The tiers behind each body and the `/templates` Handoffs tab that edits the global one are
[`global-stores`](../../global-stores/SKILL.md)' subject.

## The Content tab (`044` read-only, `045` editable)

**Read.** `getAgentBody` (`agent-descriptions.ts`) resolves the file through the **same** `findAgentFile`
tier walk as the description editor (project → user → maestro → plugins), so the tab can't show a
different agent's file than the rest of the page. It returns the plain slice past the frontmatter, with
no tier label.

**Editability** is the description's gate (`contentEditable = descriptionEditable`). A project-tier agent
gets a pencil in view mode and a textarea in edit mode, which fills the pane and scrolls natively instead
of auto-growing, since a body can run very long. Any other tier stays read-only, with `contentNote` below
(one of the three drifting strings, see `SKILL.md`). Forking copies the body too, so a fork is editable at
once.

**Write.** `setAgentContent` uses the same walk and gate, then `replaceBodyInFrontmatter`: the inverse of
the description write, it keeps the frontmatter block byte-for-byte and replaces everything after it.
Unlike the description, the body is **never normalized**. `AgentContentResult` deliberately echoes no
`content`: on success `handleSave()` calls `setContent(d.content)`.
