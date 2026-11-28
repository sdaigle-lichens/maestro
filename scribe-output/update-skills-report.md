# update-concept-skills (unattended)

- started by: the code-graph Stop/SubagentStop hook
- finished: 2026-11-27T23:40:05.981Z
- concepts behind HEAD: maestro-architecture, plugin-libs-parity
- model: the claude CLI's default model (set CODE_GRAPH_UPDATE_MODEL to choose one, e.g. haiku)
- permissions: dontAsk; file edits only under scribe-output/update-staging/ and scribe.config.json; git diff|log|show only through code-graph git, which refuses --output
- trigger: CODE_GRAPH_AUTO_UPDATE=0 turns the trigger off; until then, a stop with a concept behind HEAD may start a token-spending run (at most one per interval)
- claude exit: 0
- result: complete
- changes are left uncommitted: review with git diff

## Installed by the runner

- status: complete; the repo-level record was advanced
- maestro-architecture: stamp-only: Only handoff-label.ts changed (183: normalizeHandoffLabel, quote-tolerant UPPER_HANDOFF_LABEL_RE); sub-concepts/handoff-contract.md already documents both, and the scribe -> test edge (SCRIBE_TEST_FOLLOWUP_LABEL), at lines 76-80 and 115-117.
- plugin-libs-parity: revised, installed apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md

## Session report

I've finished the update and left everything uncommitted for you to review. One concept skill was revised, one was reviewed and still holds, and none were added or deleted.

**Scope:** `maestro-architecture` and `plugin-libs-parity`. The runner had already claimed the run, so I ran neither `--claim-update` nor `--finish-update`.

| Count | Concepts |
|---|---|
| Added | 0 |
| Deleted | 0 |
| Revised | 1: `plugin-libs-parity` |
| Untouched (reviewed, no change needed) | 1: `maestro-architecture` |

- **`plugin-libs-parity`, revised.** The full file is staged at `scribe-output/update-staging/plugin-libs-parity/SKILL.md`. It adds two facts from task 183:
  - `seed.ts` now imports `scribe-test-label.ts`, so editing that file also changes the `maestro-seed` bundle.
  - `lastHandoffLabel` gives a different answer without changing its signature (labels now pass through `normalizeHandoffLabel`). The export-name check can't catch that, so `maestro-session` has to be rebuilt.
- **`maestro-architecture`, no change.** The only changed file is `handoff-label.ts`. `sub-concepts/handoff-contract.md` already covers the label clean-up and the quote-tolerant check (lines 76–80) and the scribe → test edge (lines 115–117).

**Graph:** I re-extracted and re-applied both concepts. Each picked up one new vertex (`normalizeHandoffLabel`) and there were no renames.
- No ambiguous renames are left for a person to settle.
- `apply` printed no `note:` lines about enrichment entries it couldn't remap.
- None of the concepts had never been applied, so there were no first-time builds.

**Enrichment:** 595 targets in total across all concepts before I started; 102 of them are `maestro-architecture` and 56 are `plugin-libs-parity`. I enriched 20, the maximum this unattended run allows, and merged and applied them:
- `maestro-architecture`: `normalizeHandoffLabel`, `lastHandoffLabel`, `carriesMalformedHandoff`, `landedHandback`, `handbackHandoff`, `hasHandbackCall`, `startsRun`, `runProfile`, `isInterimStop`, `scanRun`
- `plugin-libs-parity`: `normalizeHandoffLabel`, `lastHandoffLabel`, `carriesMalformedHandoff`, `landedHandback`, `handbackHandoff`, `isInterimStop`, `testFailLabel`, `buildWorkflow`, `buildTestsWorkflow`, `maestroConfigRefusal`

**Left to enrich**, all marked `new` and still listed as targets for the next run:
- `maestro-architecture`, 92 vertices:
  - `handoff-channels.ts` (34)
  - `skill-availability.ts` (16)
  - `report-defaults.ts` (10)
  - `handoff-payload.ts` (7)
  - `handoff-label.ts`: `Entry`, `scanHandbacks`, `awaitHandback`
  - `handoff-routes.ts` (4)
  - `handoff-check.ts` (3)
  - `workflow-spec.ts` (4)
  - `handoff-defaults.ts`, `handoff-seeds.ts`, `handoff-sync.ts`, `skill-regions.ts` (2 each)
  - `report-resolution.ts`, `session-log.ts`, `session-runtime.ts` (1 each)
- `plugin-libs-parity`, 46 vertices:
  - `skill-availability.ts` (16)
  - `seed.ts`: `succ`, `cond`, `sideTracker`, `columnNodes`, `linearWorkflow`, `isInfraOnlyChain`, `seededAgentNames`, `buildInfraWorkflow`, `defaultV3Config`, `defaultSkillLists`
  - `handoff-label.ts`: `hasHandbackCall`, `Entry`, `startsRun`, `scanHandbacks`, `runProfile`, `scanRun`, `awaitHandback`
  - `handoff-routes.ts` (6)
  - `skill-lists.ts` (4)
  - `worktree-write-guard.ts` (3)

**Still owed:**
- **Full re-enrich of `plugin-libs-parity`:** because its skill text changed, the whole concept should be re-enriched (the vertices already enriched plus its 38 core ones). A main session needs to fan that out.
- **Core size:** whether this edit grew the concept's core is not measured yet. The staged SKILL.md isn't installed, so the core still reads 38.
- **Deep passes and repo version:** no skill needs a deep pass and no core is thin. The repo-level version stays at 1.40 until the runner stamps it; it moves to 1.41 if the runner's install succeeds.

**Other reporting:** the diff was small, so the inline read left no files unread, and I'm proposing no changes to the `agents` list.

`scribe-output/update-staging/manifest.json` is written. Changes left uncommitted; review the working-tree diff.
