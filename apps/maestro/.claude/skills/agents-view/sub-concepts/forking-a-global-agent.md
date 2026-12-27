# Forking a global agent, and reviewing the fork

How [`agents-view`](../SKILL.md) copies a global-tier agent into the project, and how it later shows that
the fork has fallen behind its template.

## The fork

Only the description and the Content tab body lock on a Global-tier card; every other field still saves.
The escape hatch is the Copy button in the view-mode footer (`data-testid="agent-fork-button"`), calling
`forkAgent` (`src/core/agent-fork.ts`) over `agent:fork`. This page is the renderer's only caller (`351`):
a second placement on `/workflows` is a named step with a generated agent (see `workflow-view`).

- A **same-name fork**, all the Copy button does, copies the template file byte-for-byte. Shadowing is the
  mechanism: the project's `.claude/agents/<name>.md` wins `dedupeById`, so the list shows one row, now
  from the project. The attribute rows need no copy: the fork resolves to the template's global ones.
- A **renamed fork** rewrites only the frontmatter `name:` line, and `copyAgentAttributeRows(fromName,
  toName, projectRoot)` copies the avatar/type/project-tag rows to the new name. It reads the global rows
  by name and writes rows scoped to the fork's own project (`030`); see `global-stores`.
- **A project agent with a fork record (`350`)**, such as `test` or `scribe` (same-name forks of the
  plugin's agents), is the only case where the UI offers a renamed fork: `forkRecorded` puts a new-name
  field in place of Copy. `forkProjectAgent` writes the new file from the project file's body and copies
  the base's record, changing only `agentName` and `forkedAt`, so the copy tracks the same template. A
  same-name fork is refused (that file is the base). A project agent with no record gets no fork control,
  and `forkAgent` refuses it with the reason.

Every fork writes a provenance record (`AgentForkRecord` in `contracts.ts`) to
`<projectRoot>/.claude/agent-forks.json`, **never** into the agent's frontmatter: Maestro's bookkeeping
doesn't belong in a file Claude Code reads. "Keep as fork" sets its optional `acknowledgedFrom`.

`hashAgentBody` strips **both** the `name:` and `description:` frontmatter lines (and their continuations)
before hashing, so neither a rename at creation nor a later description edit marks the fork as diverged.
Dropping the `name:` half would make every renamed fork stale-but-customized **from birth**, and the refresh
branch would never fire for it.

`/create-subagent`'s "Start from a template" (`target: "project"` only) is a **different thing**: it seeds a
new form's `name`/`description` from a picked agent and doesn't copy the body. See
`create-skills-architecture`.

## Reviewing a fork against its template (`031`)

**The mechanism is in [`agent-fork-sync`](../../agent-fork-sync/SKILL.md); read that first**: the shared
decision function, the staleness triggers, and what `update`/`keep`/`detach` write. Below is only what is
true of this page.

| Surface | What it shows |
| --- | --- |
| `/maestro`'s `ForkedAgentsCard` (`maestro.tsx`, `data-testid="maestro-diverged-forks"`) | The count from `useInstall().agentSync`, linking to `/agents`. Renders nothing when `diverged` is empty. |
| This page's banner (`data-testid="agent-fork-diverged"`) | One chip per diverged fork at the top of `<main>`; clicking one selects it. |
| `agent-fork-review.tsx` (`data-testid="agent-fork-review"`, `data-verdict`) | Both descriptions side by side, the body diff (`data-testid="agent-fork-diff"`), and **Update / Keep as fork / Detach**. |

- **The review renders BELOW the card, not inside `AgentCard`**, and is hidden while editing: a conditional
  diff inside would make the card's height vary and break `CARD_MIN_HEIGHT`.
- **Update is offered even for a stale-customized fork, behind a two-click confirmation** ("Take the new
  body…" → "Discard my edits and take it"). "Never overwritten" is a promise about the **automatic** path
  (`computeAgentSync` writes nothing, ever); refusing a user who has read the diff would leave no way to
  take the update.
- **Both descriptions are shown on purpose.** A fork syncs its body while its description stays the user's,
  so the description can end up promising something the new body no longer does.
- The banner counts `summary.diverged`, deliberately narrower than `refreshed + staleCustomized`.
