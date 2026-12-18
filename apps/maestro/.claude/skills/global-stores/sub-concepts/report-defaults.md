# Report defaults

The global fallback tier for a per-agent "Mandatory Output Format" report, in
`~/.claude/maestro-report-defaults.sqlite`.

**Two tables:** `agent_reports` (agent_name → report_id) and `reports` (report_id → content +
version). The indirection through `report_id`, rather than keying content directly by agent name,
is what would let a future global-editing UI point two agents at one shared report without a schema
change — nothing in this slice creates that sharing itself.

Resolution order at dispatch: the project's `reports` slice → this global tier → no report at all.

**Shared across checkouts (`171`).** Like the handoff store, this file is machine-wide, and opening it
moves a superseded seed row to the opening build's seed. `maestro-install.js --checkout-seeds` reads the
checkout's own `seededReportDefault()` instead, so `pnpm refresh:runtime` never opens it.

**There is no seed tier under it, which is why `035` was a real bug rather than a degradation.** The
`SubagentStart` hook `require`s `lib/maestro-report-defaults.cjs` inside a try/catch (for a `node`
older than 22.5), and until `035` that lib was not copied into `.claude/scripts/lib/` — so a project
running its own copy of the hook fell straight past the middle tier to *nothing*, silently, for any
agent whose report exists only globally (one used outside Maestro's routing, since the sync
materializes a project file only for agents in `agents_available`). Handoffs survived the same gap
because they have a seed; reports do not. The lib is now a `STATIC_ASSET` in both install
implementations.
Install/update syncs a project's `.claude/reports/*.md` _from_ here, and `MaestroReportEntry.syncedFrom`
is how the staleness check tells a materialized copy from a hand-authored override.

**`priorReportSeeds(agentName)` (`059`) exports what was a private constant**, so `report-sync.ts`
and the terminal path's `maestro-report-defaults.cjs` bundle can both build the `matchesKnownVersion`
set `decideSync`'s `adopt` verdict needs — see `agent-fork-sync`'s shared-decision sub-concept. It is
`report-defaults.ts`'s equivalent of `handoff-seeds.ts`'s already-exported `PRIOR_SEEDS`, kept private
until now only because nothing needed it outside this module.

**At most two priors per agent (`340`).** `PRIOR_SEEDS` keeps the two most recently superseded bodies per agent; the comment beside it says why. An untouched store row or project copy one or two versions behind still upgrades silently. An older body is no longer recognised, so it is neither refreshed by the store nor adopted by the sync. An edited copy of it is reported `stale-customized` and brought forward by `/maestro-update`'s reconcile offer. The per-version history below is the pre-`340` record.

**The reconcile offer does not cover this store.** An edited row in `~/.claude/maestro-report-defaults.sqlite` (the app's `/templates`) matches no prior and is left exactly as it is; `/maestro-update` never merges or rewrites it.

**A body leaves `PRIOR_SEEDS` while it is current and returns when superseded.** A prior equal to
the current body would be "refreshed" (version bumped) on every open. `090` made the scribe's V1
body current again, so it was dropped from `PRIOR_SEEDS.scribe`; `114` appended
`SCRIBE_ENDING_NOTE` (the `SKILL_GAPS_HANDLED:`/`HANDOFF:` ending rule) to it, so `SCRIBE_REPORT_V1`
is a prior again beside `SCRIBE_REPORT_V2`. `144` scoped the gap note's path to
`.claude/channels/<scope>/scribe/<agent>.1.md` (the agent reads `<scope>` from its injected context),
so each backend-like/test body before it is a v5 prior (`backendLikeV5`, `TEST_REPORT_V5`) and the
scribe's unscoped ending note is `SCRIBE_REPORT_V3` (`scribeEndingNote(gapsDir)` builds both).

`239` (from `254`) split the scribe's unfinished rule by the files that must still change, so the
pre-`239` body `SCRIBE_REPORT_V5` (`scribeReport(SCRIBE_UNFINISHED_V1)`) is a prior beside the current
`SCRIBE_REPORT`.

`148` rewrote three current bodies, so each predecessor is a prior: backend gained a mandatory
`testTargets` section (`backendReport()`; the old shared body is `backendLikeV6("backend")` — frontend,
mobile and infra still use `backendLikeReport`), test gained `gates`/`gatesSkipped`/`notCaught`
(`TEST_REPORT_V6`), and scribe lists per-file evidence (`SCRIBE_REPORT_V4`). The `test/reviewer`
handoff seed gained `commands_run`/`negative_control`/`real_path_exercised`, its flat predecessor
appended to `PRIOR_SEEDS["test/reviewer"]`. The bundled `test.md` and `scribe.md` also declare
`model: claude-haiku-5-5` in frontmatter. Report bodies stay project-neutral: they tell the agent to
name the project's own commands, never to run a specific one.

`155` moved test hints off the reports, because the orchestrator never forwards a report:
`backendReport()` dropped `testTargets` for `BACKEND_TEST_HINTS_NOTE` (where the hints went), so `148`'s
body is the prior `backendReportV7()`. The hints themselves live in the `<sender>/test` channel
file, built by `testHints()` in `handoff-seeds.ts` for backend, frontend and mobile alike (one
builder on purpose: the `hintsOnly` framing is a shared contract). Its pre-`155` bodies are priors
(`*_TO_TEST_V2`). The test report gained acceptance coverage, test origin and skipped hints
(`TEST_REPORT_V7` is the prior), then `knownGaps` (`27e12e8`: work a later step owns, or a check
that only passes after a commit; `TEST_REPORT_V8` is the prior). The `test/reviewer` seed gained
the same fields and `known_gaps` (`TEST_TO_REVIEWER_V2`/`V3` are priors).

Files: `src/core/report-defaults.ts`, `src/core/report-resolution.ts`, `src/core/report-sync.ts`,
`src/core/reports.ts`.
