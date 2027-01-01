---
name: global-stores
description: "Maestro's machine-wide node:sqlite stores under ~/.claude: skill tags, agent types and project tags, report and handoff defaults, avatars, and why each is global. Use when adding a store, or asking where a tag or default comes from, why it survives a project switch, or why agent-fork.ts was split."
metadata:
  type: concept-skill
  version: "2.19"
  last-update: 1e37012778e4e320bc89ede1deb6b7c1b9494e7e
---

# Global stores

Six modules in `apps/maestro/src/core` share one mechanism: a `node:sqlite` database under
`~/.claude`, one store per machine, read by every project the app opens. They are the deliberate
counterweight to [`maestro-config-model`](../maestro-config-model/SKILL.md) — state that is
explicitly _not_ per-project.

| Store                                         | File                    | Keyed by                            |
| --------------------------------------------- | ----------------------- | ------------------------------------ |
| `~/.claude/maestro-skill-tags.sqlite`         | `skill-tags.ts`         | skill id                            |
| `~/.claude/maestro-agent-types.sqlite`        | `agent-types.ts`        | `(project_root, agent_name)` (`030`) |
| `~/.claude/maestro-agent-project-tags.sqlite` | `agent-project-tags.ts` | `(project_root, agent_name)` (`030`) |
| `~/.claude/maestro-report-defaults.sqlite`    | `report-defaults.ts`    | agent name → report id              |
| `~/.claude/maestro-handoff-defaults.sqlite`   | `handoff-defaults.ts`   | `"<sender>/<receiver>"` (`033`)      |
| `~/.claude/maestro-avatars.sqlite`            | `avatar-store.ts`       | `(project_root, agent_name)` (`030`) |

Each exports a `DEFAULT_*_DB_PATH` constant, and each accepts an override so tests never touch the
real machine's store.

**Shared, not per checkout (`171`).** One file serves every checkout and worktree on the machine, and
opening the report or handoff store runs a seed refresh that moves rows to the opening build's seed. So
a script that syncs a checkout's tracked files from these stores can pick up another branch's body.
`maestro-install.js --checkout-seeds` avoids the stores entirely (see
[handoff defaults](sub-concepts/handoff-defaults.md)).

A seventh sqlite file sits beside them but is a catalog, not a per-thing store:
`~/.claude/maestro-project-tags.sqlite` (`project-tags.ts`: `readAllProjectTags`, `addProjectTag`,
`removeProjectTag`), the vocabulary skill tags and agent project tags key against — see
[Agent types and project tags](sub-concepts/agent-classification.md). `skill-lists.ts` (also mapped
here) is **not** a store: it is the pure, `unknown`-tolerant reader of `maestro.json`'s start/end skill
lists, its one landing skill (`192`) and its pull-request skill (`193`), shared by the app and the runtime scripts via
`lib/maestro-skill-lists.cjs`. `resolveSkillLists` returns `landingSkill` and keeps it (and both built-in
landing skills, `maestro:land-the-task` and `maestro:land-the-task-with-pr`, `BUILT_IN_LANDING_SKILLS`) out of
`maestroEnd`; it also returns `prSkill`, which is `pr_skill` when usable and `git:create-pr` otherwise
(`DEFAULT_PR_SKILL`, never empty). `skillListsSlice` puts the resolved result back
into the shape `maestro.json` stores, for the app's read and save handlers. See
[`maestro-config-model`](../maestro-config-model/SKILL.md)'s skill-lists sub-concept.

## Keyed by project, not just agent name (`030`)

The three per-agent stores — types, project tags, avatars — widened their primary key from
`agent_name` alone to `(project_root, agent_name)`, `project_root = ''` meaning "global". This
matters only for a `project`-tier agent: two unrelated projects that each define
`.claude/agents/reviewer.md` no longer share one avatar/type/tag row. `user`/`maestro`/plugin-tier
agents are unaffected — they're the same agent everywhere, so they still key on `''` (global).

Every read/write function on these three takes an optional trailing `projectRoot?: string`:

- **Omitted** → touches the GLOBAL row only. This is what `/templates` and the plugin's
  install-time reader do, unchanged from before `030`.
- **Passed on a bulk read** (`readAllAgentTypes`, `readAllAgentProjectTags`, `readAllAvatars`) →
  one SQL query returns the global rows unioned with `projectRoot`'s own rows; a later row for the
  same agent name overwrites the earlier one as the result map is built, because `''` collates
  before any real path — so a project's own override wins over the global default for that project
  only.
- **Passed on a write** (`setAgentType`, `setAgentProjectTag`, `setAvatar`) → targets that
  project's own row exclusively.

**No migration.** Each store's `openDb()` calls a `dropLegacySchema()` helper that `DROP TABLE`s a
pre-`030` shape (no `project_root` column) before the `CREATE TABLE IF NOT EXISTS`/`seedIfEmpty`
that follows — a deliberate, one-time data loss, acceptable because Maestro wasn't installed
anywhere that mattered yet.

`report-defaults.ts` was deliberately **not** touched — it's already the global fallback tier by
definition (see below), a different kind of thing from these three's per-instance metadata.

## Why global — the reasons are not the same

Do not collapse these into one rationale; the modules' own headers distinguish them:

- **Skill tags and avatars** are global because _the thing is the same thing everywhere_: a skill is
  the same skill wherever it is used, an agent of the same name should look the same everywhere.
- **Report defaults and handoff defaults** are global for a different reason: they are the
  **fallback tier** a project falls back to when it has no opinion of its own, and the thing
  install/update syncs a project's `.claude/reports/*.md` and `.claude/handoffs/**.md` _from_.

**These two are the only stores a HOOK reads, and since `035` it reads them from the project's own
copy too.** Their generated bundles (`lib/maestro-report-defaults.cjs`,
`lib/maestro-handoff-defaults.cjs`) are in `install.ts`'s `STATIC_ASSETS`, so
`maestro-inject-agent-context` resolves both tiers whether it runs from the marketplace cache or
from `<project>/.claude/scripts/`. Before `035` the project copy's `require` resolved nothing, its
try/catch swallowed the failure, and the tier silently did not exist: no output format at all for an
agent whose report is only global (reports have **no** seed tier), and the shipped seed instead of
the user's global row for a handoff. So a store these hooks read must keep a bundle safe under a
bare, possibly old `node`, and `require`ing a *third* store from the hook means adding its bundle to
`STATIC_ASSETS` in **both** install implementations. See `installing-maestro`'s manifest
sub-concept.

## Seeded reports are a short plain-text reply (`425`)

`SEED_REPORTS` (`report-defaults.ts`) no longer asks for a JSON report. Every body starts with
`replyFormat()`: a plain-text reply of at most 500 characters (`verdict:`, `result:`, `checks:`,
`not run or failed:`, `doubts:`, then `HANDOFF:` last). Doubts, failures and failed or skipped checks do not count toward it (`430`): one short line each, only when it could change a decision. The scribe's has no `verdict:` and adds
`SKILL_GAPS_HANDLED:` just before `HANDOFF:`. Detail a later agent needs goes in the handoff file.

- **`more:` is not a standing field (`428`).** A sentence after the block says to add
  `more: <receiver>/<file>` only when a fact that could change a decision is missing from the reply. The
  path is relative to the task's channel scope, then its `.consumed/` folder once delivered.
- `builderReport()` builds frontend, mobile and infra; `BACKEND_REPORT`, `TEST_REPORT` and
  `SCRIBE_REPORT` add their own rules (the scribe never lists files it checked and left unchanged).
- There is no `skillsTriage` field: the SubagentStop hook records the skills a run loaded (see
  [`log-view`](../log-view/SKILL.md)).
- **When you change a body, move its old text to `PRIOR_SEEDS` verbatim and drop the oldest past two**,
  or the change silently never reaches an existing store. A change to a shared part (`replyFormat`)
  supersedes every agent's body, so keep the old part as its own function (`replyFormatV3`) and rebuild
  each prior from it. Delete a dropped body and its helpers from the code.
- The two priors are now the pre-`430` reply (`BACKEND_REPORT_V11`, `builderReportV2`, `SCRIBE_REPORT_V9`,
  `TEST_REPORT_V13`) and the pre-`433` reply (`BACKEND_REPORT_V12`, `builderReportV3`, `SCRIBE_REPORT_V10`,
  `TEST_REPORT_V14`), built from `replyFormatWith` with `LIMIT_V2` or `LIMIT_V3` and the pre-`433` gap note
  `skillGapsNoteV1`. Older bodies named in
  [Report defaults](sub-concepts/report-defaults.md)'s history are gone from the code.

## `handoff-defaults.ts` is not a copy of `report-defaults.ts` (`033`)

Same argument for being global, deliberately different shape: one table instead of two, a
path-shaped id, a sqlite-free seed module, and two editing surfaces since `034`. All of it is in
[Handoff defaults](sub-concepts/handoff-defaults.md).

**30 seeded keys since `239`** (25 before it). `handoff-seeds.ts` gained `scribe/test` (`SCRIBE_TO_TEST`, `227`): the
scribe's route back to @test when a documentation change needs a test edit the scribe may not make,
labelled with `SCRIBE_TEST_FOLLOWUP_LABEL` (`scribe-test-label.ts`). The body asks for the edit at most
once per task, which is what bounds the scribe → test → … → scribe cycle the seeded workflows form; its
pre-`239` "once per run" body is `SCRIBE_TO_TEST_V1`, a `PRIOR_SEEDS` entry. `239` also added
`infra/test` and `scribe/backend|frontend|infra|mobile`, and the builder routes (`builder-followup-routes.ts`).

**The four builder→test seeds (backend, frontend, mobile, infra) change together.** `336` shortened their
`howToRun` placeholder; `438` added the `brokenTests` field (`BROKEN_TESTS_FIELD`: the tests the change
breaks, grouped by reason, never a failure the builder can't explain). The pre-`438` body is `*_TO_TEST_V5`
(infra: `INFRA_TO_TEST_V2`) and sits first in `PRIOR_SEEDS`, the pre-`336` one (`*_TO_TEST_V4`, infra `V1`)
next, so a store row or project file holding either text upgrades to the new one. Unlike the reports, no
prior is dropped. The module still imports nothing.

## The exception: a description is not a store

`/agents` also edits an agent's **description**, and that one deliberately does *not* get a store:
`src/core/agent-descriptions.ts` writes it back into the agent's own `.md` frontmatter over the
`agent:describe` channel. That is the test to apply before adding another store — type, project
tag and avatar are **Maestro's own metadata**, meaningless to a Claude session, so a machine-wide
copy is the truth; a description is the line **Claude Code itself reads** to decide when to dispatch
the agent, so a copy beside the app would make the page show one sentence while every run used
another.

Two guards bound the write, and both are about not lying to the user:

- `EDITABLE_AGENT_SOURCES` (`contracts.ts`) is `["project"]` (narrowed from `["project", "user",
  "maestro"]` in `029` — the `maestro` entry was editable by accident: bundled agents are ordinary
  files in a repo checkout but live inside `app.asar` in a packaged build). Every non-project tier is
  refused: `user`-tier agents belong to no project and are shared by every project on the machine;
  `maestro`/an **installed plugin's** agents live in a version-keyed marketplace cache that the next
  plugin update overwrites, so an edit there is discarded, not merely unowned.
  `describeUneditableSource` gives each its own message — see `agents-view`. `contracts.ts` is
  otherwise interfaces-only; this is a deliberate value export (alongside `GLOBAL_TAG` /
  `AVATAR_CATEGORIES` / `AGENT_TYPES`) so the renderer can decide from `source` alone with no round
  trip. (`034`'s `BUNDLED_AGENT_NAMES` used to join this list; `043` removed it once the Handoffs
  tab's pair roster moved to a picked project's own `agents_available` — see `handoff-defaults.md`.)
- `setAgentDescription` additionally `fs.access(W_OK)`-checks the file, so a packaged build's
  read-only bundled agents report why instead of appearing to save.

`replaceDescriptionInFrontmatter` **refuses** a YAML block scalar (`|`, `>`) or a value continued on
the next line rather than flattening it: `parseFrontmatter` already misreads those, and rewriting
only the first line would leave the continuation dangling as garbage keys.

## A fourth writer, on a fork

`agent-fork.ts`'s `copyAgentAttributeRows(fromName, toName, projectRoot, dbPaths?)` (`029`, rekeyed
`030`) is a new consumer of three of these six stores — avatar, agent type, project tag — called
only for a **renamed** fork on `/agents`. The read side stays name-only/global (a fork's source is
always a global-tier template), but the write side passes `projectRoot` — the new fork's own
project — since the copy always lands on a project-tier agent, and after `030`'s rekey landing it on
the global row would leak into every other project. A same-name fork needs no copy at all: the
shadowing row *is* the template's own global row. See `agents-view`.

**This writer is why `agent-fork.ts` was split in two (`031`).** It touches three sqlite stores, so
`agent-fork.ts` transitively imports `node:sqlite` — and `031`'s fork-staleness check reaches the
plugin's hook scripts through a generated bundle that runs under a bare `node` which may predate
that module (the same constraint `maestro-skill-tags.cjs` lives with). So the sidecar and the
frontmatter arithmetic moved to **`agent-fork-record.ts`** (`agentForksPath`, `readAgentForks`,
`writeAgentForkRecord`, `removeAgentFork`, `bodyForHashing`, `hashAgentBody`, `mergeForkBody`,
`renameAgentInFrontmatter`), which imports no store; `agent-fork.ts` keeps `forkAgent` and
`copyAgentAttributeRows` and re-exports the rest, so every existing import still resolves. The
property to preserve: `grep -c "node:sqlite" plugins/maestro/scripts/lib/maestro-agent-sync.cjs`
must stay **0**. Adding a store import to `agent-fork-record.ts` breaks that silently — the bundle
still builds, and only a bare-`node` run notices.

## Why `node:sqlite`

No native module, and therefore no `electron-rebuild` step. `skill-tags.ts`'s header carries the
full argument — the other five cite it rather than restating it. A new store should use the same
mechanism for the same reason.

**The version floor is not the app's, it's whatever `node` is on the session's PATH.** Electron 40
bundles Node 24, where `node:sqlite` loads fine (with the standard experimental-feature warning). The
test suite or `maestro-install.js` running under an older *system* `node` needs at least **22.5** for
the module to exist at all — which is why `maestro-install.js` wraps its
`require("./lib/maestro-skill-tags.cjs")` in try/catch: an old `node` degrades to the pre-tags, fully
Claude-driven best-fit flow instead of failing the install. That degradation only works because the
bundler keeps `node:sqlite` as a real `require()` rather than inlining a shim — see
[`plugin-libs-parity`](../plugin-libs-parity/SKILL.md).

## Skill tags, and the trap: `SKILL_TAGS` is gone

`skill-tags.ts` stores a user's manual annotation once per skill id in
`~/.claude/maestro-skill-tags.sqlite`, shared across every project. It has **two** dimensions:

- **`projectTags`** — which `project-tags.ts` catalog entries the skill applies to, plus `GLOBAL_TAG`
  for "regardless of project tag".
- **`agentTypes`** — which of `agent-types.ts`'s closed vocabulary the skill applies to, plus
  `GLOBAL_TAG` for "regardless of agent type".

Both are edited together in one Skills-tab row and always read together — `skillMapFromTags` is
where they combine to decide which skills a given seeded agent instance receives. Routing is by
_what kind of agent and what kind of project_, never by agent name. Edited from the `/skills` route;
see also `plugins/maestro/skills/update-skill-tags`.

The old single-dimension `SKILL_TAGS` was literally the seven built-in agent _names_, matched 1:1
against an agent's name. It conflated "which kind of project" with "which kind of agent" into one
flat list and could only route a skill to an agent whose name it already knew. The two dimensions
match instead against a seeded agent _instance's_ own stored attributes, which is what decouples
Maestro from a fixed agent roster. Any code or doc still routing by agent name is working from the
retired model.

## Relationships

- [`agent-fork-sync`](../agent-fork-sync/SKILL.md) — why the sidecar and the frontmatter helpers had
  to leave `agent-fork.ts`: its `copyAgentAttributeRows` writes three of these stores, so it drags
  `node:sqlite` into any bundle that imports it. Also `syncProjectHandoffs`, `decideSync`'s third
  caller, which syncs `.claude/handoffs/` from this store the way `report-sync.ts` syncs
  `.claude/reports/`.
- [`maestro-config-model`](../maestro-config-model/SKILL.md) — the per-project counterpart; the
  `reports` and `handoffs` slices are what override the `report-defaults` and `handoff-defaults`
  tiers.
- `maestro-architecture` (at the repo root `.claude/skills`) — the `SubagentStart` hook resolves a
  report *and* a per-route handoff protocol across these tiers at dispatch time.
- [`plugin-libs-parity`](../plugin-libs-parity/SKILL.md) — five of these six have a generated CJS
  twin under `plugins/maestro/scripts/lib/` so hooks can read them without `node_modules` (every one
  but `avatar-store.ts`).
- [`agents-view`](../agents-view/SKILL.md) — the fourth writer above, and the "Fork into this
  project" button that triggers it.

## Sub-concepts

- [Agent types and project tags](sub-concepts/agent-classification.md) — the per-agent half of the
  two-dimensional match above.
- [Report defaults](sub-concepts/report-defaults.md) — the global fallback tier and its two tables.
- [Handoff defaults](sub-concepts/handoff-defaults.md) — the one-table twin, its path-shaped id, and
  the sqlite-free seed module that keeps the floor alive on an old `node`.
- [Avatars](sub-concepts/avatars.md) — cosmetic, layered, keyed by agent name.
