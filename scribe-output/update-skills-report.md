# update-concept-skills (unattended)

- started by: the code-graph Stop/SubagentStop hook
- finished: 2026-11-18T17:10:26.267Z
- concepts behind HEAD: task-queue, installing-maestro, updating-maestro, maestro-architecture, claude-session-bridge, electron-shell-invariants, global-stores, log-view, maestro-config-model, plugin-libs-parity
- model: the claude CLI's default model (set CODE_GRAPH_UPDATE_MODEL to choose one, e.g. haiku)
- permissions: dontAsk; file edits only under scribe-output/update-staging/ and scribe.config.json; git diff|log|show only through code-graph git, which refuses --output
- trigger: CODE_GRAPH_AUTO_UPDATE=0 turns the trigger off; until then, a stop with a concept behind HEAD may start a token-spending run (at most one per interval)
- claude exit: 0
- result: complete
- changes are left uncommitted: review with git diff

## Installed by the runner

- status: complete; the repo-level record was advanced
- task-queue: stamp-only: epics.md already covers 180 finish-worker and 181 recorded runtime/manager_approval; tasks.ts changes are within the documented cascade. 9 stale vertices re-enriched.
- installing-maestro: stamp-only: SKILL.md covers the 177 hook; the /maestro page's new Worker runtime / Channels cards were never in its scope.
- updating-maestro: stamp-only: version-bump-examples.md covers 177; install.ts changes add no new delivery path.
- maestro-architecture: stamp-only: 181 and 182 were documented in their own commits. 3 stale vertices re-enriched.
- claude-session-bridge: revised, installed apps/maestro/.claude/skills/claude-session-bridge/SKILL.md
- electron-shell-invariants: stamp-only: New 181 IPC channels follow the existing callMain and mergeSlice conventions; the skill lists no channels.
- global-stores: stamp-only: seededReportDefault (171) is documented in report-defaults.md.
- log-view: stamp-only: 174 is documented in sub-concepts; worktree-footprint belongs to task-queue. 2 stale vertices re-enriched.
- maestro-config-model: stamp-only: The 181 commit updated the skill for the worker runtime slice. 3 stale type vertices re-enriched.
- plugin-libs-parity: revised, installed apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md

## Session report

## Update concept skills report (unattended)

All 10 concepts in scope were reviewed. **2 revised, 8 stamp-only, 0 added, 0 deleted.** Nothing is committed, and no stamp, claim or finish was run, because the runner does those.

| Concept | Action | Reason |
| --- | --- | --- |
| task-queue | stamp-only | `epics.md` already covers task 180 (finish-worker) and task 181 (recorded runtime and manager approval) |
| installing-maestro | stamp-only | Task 177's hook is covered; the new settings cards on the `/maestro` page were never part of this skill |
| updating-maestro | stamp-only | `version-bump-examples.md` covers task 177 |
| maestro-architecture | stamp-only | Tasks 181 and 182 were documented in their own commits |
| claude-session-bridge | **revised** | The `child_process` allow-list row lacked `epic-boundary.ts` and `worker-launcher.ts`; the `claude-cli.ts` row now covers `systemDirs` (task 179) and the new line count |
| electron-shell-invariants | stamp-only | The new task 181 IPC channels follow the existing conventions; the skill lists no channels |
| global-stores | stamp-only | `seededReportDefault` (task 171) is documented in `report-defaults.md` |
| log-view | stamp-only | Task 174 is documented in the sub-concepts |
| maestro-config-model | stamp-only | The task 181 commit already updated this skill |
| plugin-libs-parity | **revised** | Added task 182's `originHeadUnsetMessage` export and the new `defaultBranch` behaviour (`origin/HEAD` only, else `null`); the task 181 sentence now lists all its worker-lock and `maestro-epic` exports |

The 2 revised SKILL.md files and `manifest.json` are in `scribe-output/update-staging/`.

**Graph:** all 10 concepts were re-extracted and applied with `--approve-unambiguous-renames`.
- 612 enrichment targets existed before enrichment.
- No concept was a first-time build, and no `note:` lines were printed.
- 17 stale targets were enriched (partials are in `update-staging/partials/`). task-queue's stale count is now 0.

| Concept | Stale targets enriched |
| --- | --- |
| task-queue | 9 |
| maestro-architecture | 3 |
| maestro-config-model | 3 |
| log-view | 2 |

**Ambiguous renames left for a person** (installing-maestro, all in `routes/maestro.tsx`). Settle them with `code-graph enrich prune installing-maestro` or a re-enrich:
- effect-170 → effect-1270 (0.97)
- effect-271 → effect-274 (0.96)
- effect-674 → effect-677 (0.96)
- effect-828 → effect-831 (0.93)
- effect-758 → effect-761 (0.93)
- effect-907 → effect-942 (0.93)
- effect-1065 → effect-1112 (0.90)

**Left to enrich:**
- `installRuntime` is stale in both installing-maestro and updating-maestro. I skipped it: each copy has 45 unreasoned edges.
- All the new targets: task-queue 70, installing-maestro 21, updating-maestro 5, maestro-architecture 101, log-view 68, maestro-config-model 37.
- A whole-concept re-enrich of claude-session-bridge and plugin-libs-parity, the two revised concepts.

**Gaps for a follow-up:**
- installing-maestro's `sub-concepts/manifest.md` hook table lacks task 177's PostToolUse row.
- create-skills-architecture's `marketplace-repository.md:53` `child_process` list lacks `epic-boundary` and `worker-launcher`. That concept was out of scope.
- No glob covers these core files: `worker-launcher.ts`, `worker-lock.ts`, `worker-readiness.ts`, `worker-runtime.ts`, `landing-guards.ts`, `human-review-gate.ts`, `manager-approval.ts`. They are single files rather than a new directory, so I added no concept.

**Agents list:** I did not check it this run (`cg skills agents` vs `agents-discover`), so there is no proposal.

Every file was read. The repo-level record is still at 1.36 for the runner to advance. Review the changes with `git diff`.

## Ambiguous renames left for a person

- installing-maestro: effect-170 → effect-1270 (apps/maestro/src/renderer/src/routes/maestro.tsx, score 0.97): not applied; no enrichment entry was orphaned
- installing-maestro: effect-271 → effect-274 (apps/maestro/src/renderer/src/routes/maestro.tsx, score 0.96): not applied; no enrichment entry was orphaned
- installing-maestro: effect-674 → effect-677 (apps/maestro/src/renderer/src/routes/maestro.tsx, score 0.96): not applied; no enrichment entry was orphaned
- installing-maestro: effect-828 → effect-831 (apps/maestro/src/renderer/src/routes/maestro.tsx, score 0.93): not applied; no enrichment entry was orphaned
- installing-maestro: effect-758 → effect-761 (apps/maestro/src/renderer/src/routes/maestro.tsx, score 0.93): not applied; no enrichment entry was orphaned
- installing-maestro: effect-907 → effect-942 (apps/maestro/src/renderer/src/routes/maestro.tsx, score 0.93): not applied; no enrichment entry was orphaned
- installing-maestro: effect-1065 → effect-1112 (apps/maestro/src/renderer/src/routes/maestro.tsx, score 0.90): not applied; no enrichment entry was orphaned
