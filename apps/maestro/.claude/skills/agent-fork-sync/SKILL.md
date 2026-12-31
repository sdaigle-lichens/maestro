---
name: agent-fork-sync
description: "How a project-local fork of a global template is kept in step: decideSync in sync-decision.ts, shared by the report, agent and handoff syncs; version vs hash checks; agent-forks.json. Use when changing a *-sync.ts file, a fork is wrongly reported behind, or the app and terminal disagree."
metadata:
  type: concept-skill
  version: "2.12"
  last-update: 175fc6242f5a80536402ad309cd0a567bbf750c4
---

# Keeping a copy in step with the thing it was copied from

Two things in this repo are a **project-local copy of a moving global template**:

- a **report** — `.claude/reports/<agent>.md`, copied from the global report-defaults store;
- a **forked agent** — `.claude/agents/<name>.md`, copied from a `user`- or plugin-tier agent by
  `/agents`' "Fork into this project" (`029`), with its provenance recorded in a sidecar.

They look nothing alike and they age identically. Both can be untouched-and-behind, both can be
edited-by-the-user, both can have had their template deleted out from under them, and in every one
of those states the right answer is the same. That answer is written down **once**, in
`src/core/sync-decision.ts`, and this skill exists to keep it that way.

```
              ┌──────────────────────────────────────────────┐
              │  sync-decision.ts  ·  decideSync()           │   pure. no fs. knows nothing
              │  detached / no-template / materialize /      │   about reports, handoffs
              │  adopt / stale-customized / refresh /        │   or agents.
              │  unchanged                                   │
              └──┬───────────────────┬─────────────────────┬─┘
                 │                   │                     │
        ┌────────┴────────┐ ┌────────┴────────┐ ┌──────────┴───────────────────┐
        │ report-sync.ts  │ │ handoff-sync.ts │ │ agent-sync.ts                │
        │ per AGENT       │ │ per ROUTE PAIR  │ │ per FORKED AGENT             │
        │ WRITES on inst. │ │ WRITES on inst. │ │ WRITES NOTHING (read-only)   │
        └─────────────────┘ └─────────────────┘ └───┬──────────────────────┬───┘
                                                    │                      │
                                            /agents review card    maestro-step0.js (hook)
                                            (+ /agents banner)     maestro-agent-forks.cjs
                                                                   (maestro-update)
```

**Why one function and not two implementations that agree today.** The failure mode is not a wrong
answer, it is *two* answers, each correct for the surface that produced it, diverging silently over a
year — the same argument `resolveReport` makes for the hook and the app. `031` lifted these branches
out of `report-sync.ts` rather than paraphrasing them, preserving the order exactly: the report
sync's tests passed unmodified, which is the evidence that nothing moved.

## The seven verdicts

`decideSync` answers with one of `detached` / `no-template` / `materialize` / `adopt` /
`stale-customized` / `refresh` / `unchanged`, and **the branch order is the contract**: `detached` is
checked first, so "the user owns this" outranks everything, and `stale-customized` is decided
**before** `templateAdvanced` is consulted, so the user's edit outranks whether an update exists.
Both orderings are asserted directly in `test/core/sync-decision.test.ts`, because a reordering would
still pass every other test in the repo.

The two things that genuinely differ between callers arrive **already answered**, as `localHash` and
`templateAdvanced`. Adding a caller means answering those two questions for it — not adding a branch
here. `033` proved the cost: `handoff-sync.ts` became the **third** caller and reused both of
`report-sync.ts`'s answers verbatim, so it added no branch and no test to `sync-decision.test.ts`.
Only its candidate set is new.

See [the shared decision](sub-concepts/the-shared-decision.md) for the branches in order, the three
`SyncTracking` states, what each caller passes, and the rule for adding a fourth.

## The two triggers, and why they are not the same question

This is the part that looks like an inconsistency and is not.

**Plugin tier → the `version` STRING must differ AND the body hash must differ.** Both halves, each
ruling out the opposite mistake, and both directions pinned by a test:

- The **version** half makes the check *necessary*. A plugin's files come from a per-VERSION
  marketplace cache that `autoUpdate` re-pulls only when `plugin.json`'s `version` changes (see
  `updating-maestro`, at the repo root `.claude/skills`), so a plugin agent's content *cannot* reach
  a machine without a bump. An edit shipped without one has reached nobody: *no update available* is
  the correct answer, and reporting otherwise would promise a refresh no delivery path can deliver.
- The **body** half makes it *sufficient*. A bump says the PLUGIN moved, not that this agent did —
  and this repo bumps `plugin.json` for every change under `plugins/`, almost none of which touch
  `agents/`. On the version alone, every release lit the `/maestro` banner for every fork on the
  machine and sent the user to a review card that then told them the body was identical to the
  template's.

**`user` tier → compare template content hashes alone.** `~/.claude/agents/*.md` are hand-edited
files with no version anywhere; nothing but the bytes can notice.

`report-sync.ts` is a third answer to the same question: the global store's integer `version`, with
`>` rather than `!==`, because that number only ever goes up. `handoff-sync.ts` uses that same answer
against `maestro-handoff-defaults.sqlite`, so there are three definitions of "the template moved",
not four.

## The description does not track — and neither does the name

**A fork's `description:` never counts as a change, and neither does its `name:`.** `hashAgentBody`
(in `agent-fork-record.ts`) hashes the file with both frontmatter lines — and any continuation lines
under them — normalised out, because both are *expected* to diverge: the description is the one field
`/agents` lets you edit after forking (`029`), and the name is rewritten by `forkAgent` itself on a
renamed fork. Hashing either puts a fork permanently in `stale-customized`, so the refresh branch
never fires for it — `029` shipped exactly that bug for renamed forks and `031` fixed it.
`mergeForkBody` is the exact inverse: the two fields that hash out are the two that carry over on an
update, giving the tested property `hashAgentBody(mergeForkBody(t, f)) === hashAgentBody(t)`.

See [the fork record](sub-concepts/the-fork-record.md) for the normalisation, the tests that pin both
halves, and `mergeForkBody`'s verbatim carry-over.

## Computing writes nothing. Applying writes one agent.

`computeAgentSync` runs on **project selection** (`InstallProvider`), from the `maestro-step0` hook,
and from `/maestro-update`. It stats and reads and writes nothing at all — no file, no sidecar, no directory. Those
`.claude/agents/*.md` are usually committed, and a diff nobody asked for is hard to explain. A test
asserts it on mtimes *and* bytes across two consecutive calls.

`applyAgentSync(projectRoot, agentName, action)` is the only writer, one agent per explicit answer:
**`update`** runs `mergeForkBody`, renames back to the fork's own name, re-stamps `pluginVersion` /
`templateBodyHash` / `templateBody` and clears `acknowledgedFrom`; **`keep`** writes only
`acknowledgedFrom`; **`detach`** deletes the provenance record and touches no file, leaving the agent
on `decideSync`'s `detached` verdict. What the last two write, and why `keep` is a real choice rather
than a no-op, is in [the fork record](sub-concepts/the-fork-record.md).

## Forking has two entry points, one mechanism

**The app:** `/agents`' fork control only. `/workflows`' picker stopped forking in `351`: a second
placement there is a named step with a generated agent. See `agents-view` and `workflow-view`.

**The terminal (`081`).** `plugins/maestro/scripts/maestro-agent-fork.cjs` calls
the same `forkAgent` (bundled as `lib/maestro-agent-fork.cjs`), passing the plugin's own `agents/`
directory and `plugin.json` version where the app's main process passes its bundled ones. So a CLI
fork of a `maestro`-tier agent records the same `sourceTier`, `sourcePlugin` and `pluginVersion` as an
app fork and reaches the same `computeAgentSync` verdict. The `maestro-team-meeting` skill uses it to
apply an approved `agent.fork` proposal. It is plugin-only and never added to the copied
`maestro-agent-forks.cjs`.

## Traps

- **`summary.diverged` is not `refreshed + staleCustomized`.** Because `stale-customized` is decided
  before `templateAdvanced`, counting every customized fork would leave the `/agents` banner lit
  forever for any fork anyone ever edited. `diverged` is `refresh` ∪ (`stale-customized` **and**
  `templateAdvanced`) — an update exists that cannot be applied automatically.
- **`materialized` means something else on the agent side.** Nothing is ever materialized there; the
  bucket holds forks whose own `.md` has gone missing while the record remains. The whole summary's
  past tense is aspirational for agents: `refreshed` means "would refresh if asked".
- **Reports match known versions by text, handoffs by hash (`430`).** `report-sync.ts` and its twin in
  `maestro-install.js` answer `matchesKnownVersion` with `isKnownBody` (`report-defaults.ts`): the current
  global body or a prior seed, whitespace at the end of the file ignored, so an untracked copy an editor
  saved with a final newline is still adopted. `handoff-sync.ts` still compares exact hashes through
  `knownTemplateHashes`. `localHash` stays exact for both: a final newline added to a *tracked* copy reads
  `stale-customized`.
- **Template resolution must not go through `findAgentFile`.** It resolves in `discoverAgents`' tier
  order and hands back the fork itself — a same-name fork shadows its own template by design.
  `agent-sync.ts` consults only the tier the record names, and recovers the *template's* name from
  `record.templateBody`'s frontmatter, since a renamed fork is keyed by its own name. The channel write guard uses the same recovery (`forkTemplateOf` in `fork-template.ts`, `346`).
- **A plugin template comes from the install that applies to THIS project, never "the" install.**
  `installed_plugins.json` keeps a project-scope record for every project that ever installed the
  plugin, deleted task worktrees at old versions included. Keyed by plugin name alone the last record
  wins, and forks were compared against another project's stale template (0.15.33 instead of
  0.16.85). `pluginSourcesFor(plugins, projectRoot)` takes the record whose `projectPath` is this
  project, else the `user`-scope one, and never another project's; with neither the plugin is absent
  (→ `no-template`). Tests pass `options.pluginSources` and bypass it; `pluginSourcesFor` has its own
  cases in `agent-sync.test.ts`.
- **An agent with no record is invisible here, and that is the feature.** Hand-authored project
  agents and detached forks are the project's own answer. There is no scan that could recover what
  an unrecorded fork came from, which is why `forkAgent` writes the sidecar unconditionally.
- **`agent-fork.ts` and `agent-fork-record.ts` are split for a reason that is not tidiness.**
  `copyAgentAttributeRows` writes three sqlite stores, so `agent-fork.ts` transitively imports
  `node:sqlite`; the generated bundle the skills call must run under a bare `node` that may predate
  it. `grep -c "node:sqlite"` on `plugins/maestro/scripts/lib/maestro-agent-sync.cjs` must stay `0`.
- **A project agent can be a fork base (`350`).** `forkAgent` refuses a project agent unless it has its own record. `forkProjectAgent` copies that record field for field, changing only `agentName` and `forkedAt`, so the copy keeps the same template, plugin version and hash as its base.
- **A generated step agent is never reviewed (`351`).** `agent-sync.ts`'s `isReviewedFork` skips a record with `generated: { instance, step }` and one with `sourceTier: "project"`. The generated agent is rewritten from its base on every save and `acknowledgedFrom` is stamped each time, so an older app reads it as in step. See `generated-agents.ts`.
- **The two surfaces reaching different verdicts is a bug in one of them, never a difference of
  opinion.** They run the same compiled code over the same files. See
  [the two surfaces](sub-concepts/the-two-surfaces.md).

## Files

| File | Role |
| --- | --- |
| `apps/maestro/src/core/sync-decision.ts` | `decideSync` — the one rule. Pure, no `fs`. `331`: also `trackingOf` and `writeAndRecord` (its write is injected), shared by the report and handoff syncs, and `knownTemplateHashes`, used by the handoff sync only since `430`. |
| `apps/maestro/src/core/report-sync.ts` | Caller 1: reports, on install/update. Writes. |
| `apps/maestro/src/core/agent-sync.ts` | Caller 2: forked agents. `computeAgentSync` reads, `applyAgentSync` writes; `pluginSourcesFor` picks the plugin install that applies to the project. |
| `apps/maestro/src/core/handoff-sync.ts` | Caller 3 (`033`): handoff protocols, on install/update. Writes. Candidates come from the workflow graph, not from a list of agents. |
| `apps/maestro/src/core/fork-template.ts` | `templateNameOf` and `forkTemplateOf`: a fork's template name from its `agent-forks.json` record, for the channel write guard and the drift report. fs/path only, so the plugin bundle can import it. `roleOf` / `roleResolver(roleRoots(...))` (`350`): the role a fork plays (its template's bare name), read from the project's and the main checkout's records; the handoff, test-hint and scribe-lane lookups go through it. |
| `apps/maestro/src/core/generated-agents.ts` | `351`: writes each named step's generated agent (`<base>--<step>`) and its `generated` record on every save; `agentStepDenial` answers the step guard. |
| `apps/maestro/src/core/step-names.ts` | `351`: pure naming (`stepSlug`, `generatedAgentName`, `baseOfGenerated`, `isGeneratedRecord`). |
| `apps/maestro/src/core/agent-fork-record.ts` | The `agent-forks.json` sidecar, `hashAgentBody` (full hex SHA-256 from `shared-stamp.ts`'s `sha256`, `308`), `mergeForkBody`, `renameAgentInFrontmatter`. No sqlite. |
| `apps/maestro/src/core/agent-fork.ts` | `forkAgent` + `copyAgentAttributeRows`; re-exports the above. |
| `apps/maestro/src/renderer/src/components/agents/agent-fork-review.tsx` | The `/agents` review card (diff, Update / Keep as fork / Detach). |
| `apps/maestro/src/core/diff.ts` | The line diff both surfaces render. Pure. |
| `apps/maestro/src/core/plugin-entries/maestro-agent-sync.ts` | Bundle entry → `plugins/maestro/scripts/lib/maestro-agent-sync.cjs`. |
| `plugins/maestro/scripts/maestro-agent-forks.cjs` | The CLI: `list` / `diff` / `update` / `keep` / `detach`. Driven by `/maestro-update`. |
| `plugins/maestro/scripts/maestro-step0.js` | The readiness hook. Calls `computeAgentSync` from the bundle directly — no CLI spawn; read-only, never blocks, speaks only when something diverged. |
| `apps/maestro/test/core/sync-decision.test.ts` | The branch table, incl. the two ordering guarantees. |
| `apps/maestro/test/core/agent-sync.test.ts` | One case per `031` acceptance criterion, plus `pluginSourcesFor`'s scope selection. |
| `apps/maestro/test/core/diff.test.ts` | The diff and its elision. |

## Relationships

- `/maestro-update`'s report reconcile (`340`) — the report-side answer to `stale-customized`: `report-reconcile.ts` lists the edited copies and writes one merged copy per yes. See [the shared decision](sub-concepts/the-shared-decision.md).
- [`agents-view`](../agents-view/SKILL.md) — the review card, the diverged banner, and why the block
  renders below the card rather than inside it.
- [`global-stores`](../global-stores/SKILL.md) — `copyAgentAttributeRows`, the fourth writer of three
  of those stores, and the sqlite dependency this concept's bundle must avoid.
- [`plugin-libs-parity`](../plugin-libs-parity/SKILL.md) — how `agent-sync.ts` reaches the CLI.
- `updating-maestro` (repo root) — why a version-string comparison is the correct trigger for a
  plugin-tier fork, and why the fork check itself reaches installed projects only on a re-pull.
- `installing-maestro` (repo root) — the two runtime assets `031` added to the copied manifest.

## Sub-concepts

- [The shared decision](sub-concepts/the-shared-decision.md) — the verdicts in branch order, what each
  caller passes, and the rule for adding a fourth.
- [The fork record](sub-concepts/the-fork-record.md) — `agent-forks.json`, the hashing
  normalisation, and what `keep` and `detach` actually write.
- [The two surfaces](sub-concepts/the-two-surfaces.md) — the app and the CLI, and why neither may
  grow its own copy of the rule.
