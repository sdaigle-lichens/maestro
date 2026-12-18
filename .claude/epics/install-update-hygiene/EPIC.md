# Epic: install-update-hygiene

## Goal

Stop maestro-install and maestro-update from silently misreporting a project's managed files and workflows: keep formatters off managed files (161) and report workflow drift from the seed (162).

## Scope

In: the two tickets as written — the formatter-ignore step and staleCustomized hint (161), and the
read-only workflow drift report (162), both surfaced through `maestro-update`.

Out: auto-applying any workflow change (162 is read-only by design), creating formatter ignore files
that don't exist, and the other branch's tasks 158–160 (numbered there; this queue skips to 161 to
avoid a collision).

## Merge plan

| Order | Task | Base | Version bump | Shared surfaces with siblings |
| ----- | ---- | ---- | ------------ | ----------------------------- |
| 1 | 161 formatter ignore | `main` | Worker bumps patch on its branch | `plugins/maestro/scripts/maestro-install.js`, `plugins/maestro/skills/maestro-update/SKILL.md`, `plugins/maestro/.claude-plugin/plugin.json`, `.claude/scripts/` mirrors (via `pnpm refresh:runtime`) |
| 2 | 162 workflow drift | `main` | Worker bumps patch; on rebase after 161 merges, re-bump to the next patch above 161's | same as 161, plus the new `maestro-workflow-drift.cjs` and possibly `maestro-sandbox-allow.cjs` |

Both start in parallel from `main` (no `blockedBy`). 162 merges second: it rebases onto `main` after
161 lands, resolves `plugin.json` by taking the next patch, re-runs `pnpm refresh:runtime` instead of
hand-merging any mirror, and re-runs the parity test and full verify on the rebased commit.

**Revised (user, after 161 committed as `a4595f3`):** one PR for both. 161 is not merged to `main`
alone; 162 lands on `feat/formatter-ignore-managed-files` (rebased onto it, 0.13.29, step 8,
Report step 9), the full suite is re-run on the combined head, then the user opens one PR with
`create-pr`.

### Merge plan, second batch (226, 227; added 2026-12-04 from containerized-workers note n006)

| Order | Task | Base | Version bump | Shared surfaces with siblings |
| ----- | ---- | ---- | ------------ | ----------------------------- |
| 1 | 226 stale-ref unreadable settings | `main` (origin/HEAD) | Worker bumps patch on its branch | `plugins/maestro/.claude-plugin/plugin.json`, `plugins/maestro/skills/maestro-update/SKILL.md`, generated `scripts/lib/*.cjs` + `.claude/scripts/` mirrors |
| 2 | 227 scribe-to-test seeded route | `main` (origin/HEAD) | Worker bumps patch; on rebase after 226 (or any containerized-workers merge) take the next patch | same as 226, plus seeded workflows/handoff seeds in `apps/maestro/src/core`, `maestro-workflow-drift.cjs`, orchestrator template HANDOFFS/STEPS, `.claude/skills/maestro-architecture` |

Both start in parallel from `main` (no `blockedBy`): they edit different sections of the
maestro-update skill (stale-ref check vs. drift step). Also overlaps containerized-workers 218, 221,
222, 223, 225 on `plugin.json` and libs. Whoever merges later rebases, runs `pnpm refresh:runtime`
(never hand-merges a mirror or bundle), takes the next patch, re-runs parity and full verify.

### Merge plan, third batch (253, 254, 255; added 2026-12-06 from the 226/227 gaps and the end-1 refactor scout)

| Order | Task | Base | Version bump | Shared surfaces with siblings |
| ----- | ---- | ---- | ------------ | ----------------------------- |
| any | 253 landing-check test + app cannot-confirm note | `main` (origin/HEAD) | none expected (no plugin file) | none with 254/255 |
| any | 254 scribe-to-test route test-only rule | `main` (origin/HEAD) | Worker bumps patch; later merger takes the next patch | `plugin.json`, generated libs + mirrors (with 255 and containerized-workers tasks) |
| after 234, 241 | 255 approval-guard shared walker + shared realResolve | `main` after containerized-workers 234 and 241 merge (`blockedBy`) | Worker bumps patch; later merger takes the next patch | `approval-guard.ts` (234, 241), `plugin.json`, generated libs + mirrors |

253 and 254 start in parallel. 255 waits for 234 and 241 (both edit `approval-guard.ts`), at the
containerized-workers manager's request (n007): this epic owns 255. Whoever merges later rebases, runs
`pnpm refresh:runtime`, takes the next patch, re-runs parity and full verify. The epic end boundary
must be re-run with `--force` after these land.

**Revised (user's ticket review, 2026-12-10; recorded 2026-12-12):** 254 and 255 were closed without
work. 254 is folded into containerized-workers 239, 255 into containerized-workers 213 (items 10 and
11), so the order proposed in note n008 (241, 257, then 255) no longer concerns this epic. 253 is the
only open task: base `main` (origin/HEAD), no version bump expected, no shared surface with a sibling.

### Merge plan, fourth batch (301, 302; added 2026-12-12 from 253's report r012, user-picked)

| Order | Task | Base | Version bump | Shared surfaces with siblings |
| ----- | ---- | ---- | ------------ | ----------------------------- |
| any | 301 recovery test honours TMPDIR | `main` (origin/HEAD) | Worker bumps patch; later merger takes the next patch | `apps/maestro/src/core/worktree.ts`, generated libs `maestro-session.cjs`, `maestro-epic.cjs` + mirrors, `plugin.json` (with every open plugin task in other epics) |
| any | 302 `just lint-file` uses the package config | `main` (origin/HEAD) | none (no plugin file) | root `justfile` (with containerized-workers 299, different recipe) |

301 and 302 share nothing and start in parallel. Whoever merges later rebases; a lib conflict is
resolved with `pnpm refresh:runtime` and the parity test, never by hand.

**Hold (user, 2026-12-12), lifted:** 301 and 302 waited for 253, which merged as `111266d0`.
Both landed on 2026-12-13: 301 as `959090b0`, 302 as `75b54e03`.

### Merge plan, fifth batch (305; added 2026-12-13 from 302's report r018, user-picked, combined)

| Order | Task | Base | Version bump | Shared surfaces with siblings |
| ----- | ---- | ---- | ------------ | ----------------------------- |
| 1 | 305 auto-lint hook skips scribe-output, lint scope cannot drift | `main` (origin/HEAD), after 302 | none (no plugin file) | `.claude/hooks/auto-lint-format.*`, `.prettierignore`, `.claude/rules/auto-lint-format.md`; root `justfile` only if a recipe changes (with containerized-workers 299, different recipe, later merger rebases) |

The user suggests the "Backend - Simple" workflow for 305. 305 landed on 2026-12-13 as `c976c82b`.

### Merge plan, sixth batch (306; added 2026-12-13 from the user's bug report)

| Order | Task | Base | Version bump | Shared surfaces with siblings |
| ----- | ---- | ---- | ------------ | ----------------------------- |
| 1 | 306 stale-reference check: sandboxed ENOENT on user settings is unconfirmed, not dangling | `main` (origin/HEAD), after 305 | 306 bumps the maestro plugin patch | `plugins/maestro/.claude-plugin/plugin.json` (with every open plugin task in other epics: whoever merges later rebases), `skill-availability.ts` and its generated lib, `maestro-stale-refs.cjs`, `maestro-update/SKILL.md` |

306 was amended before any worker started, adding points from a second report of the same bug: the user-scope `settings.local.json`, the `installed_plugins.json` side check, a temp-HOME test, and a criterion that a plugin really turned off is still dangling.

The user said not to re-run the epic end boundary after 305.

### Merge plan, seventh batch (309; added 2026-12-13 from 306's m009 follow-ups, user-picked, merged into one task)

| Order | Task | Base | Version bump | Shared surfaces with siblings |
| ----- | ---- | ---- | ------------ | ----------------------------- |
| 2 | 309 sandboxed user-settings readers + read-access opt-in | `main` (origin/HEAD), after 306 merges (`blockedBy` 306) | 309 bumps the maestro plugin patch | `plugin.json` (whoever merges later rebases), `maestro-update/SKILL.md`, `maestro-manager/SKILL.md` (with 306), `maestro-sandbox-allow.cjs`, `maestro-task-status.cjs`, `.claude/scripts` mirrors |

Decisions for 309 (user, 2026-12-13): the three follow-ups are one task; the opt-in is offered read access to the user settings files rather than a `!` step per launch; host workers can read the file too (Test B: a worktree session inherits the main checkout's local settings), accepted since the user keeps no secrets there. The user's `.claude/settings.local.json` now holds `"~/.claude/settings.json"` in `sandbox.filesystem.allowRead`, added by hand for the tests.

309 done (r027, 2026-12-14): commit 80019455, verify green. Its `user-settings` command contract is in the task-queue skill, "User settings visibility (309)". Merged at 795b4733; worker finished. The `userSettingsFiles()` duplication became ticket 312 (below).

Cross-epic (n011, 2026-12-14): host-workers task 310 is blocked by 309 (same files: `maestro-sandbox-allow.cjs`, `maestro-task-status.cjs` grant code, `sandbox.md`, maestro-manager step 4.0, `plugin.json`). Note n003 sent when 309 merged; 310 started.

### Merge plan, eighth batch (312; added 2026-12-14, user-requested follow-up of 309)

| Order | Task | Base | Version bump | Shared surfaces with siblings |
| ----- | ---- | ---- | ------------ | ----------------------------- |
| 1 | 312 one definition of the user settings file list | `main` (origin/HEAD) | 312 bumps the maestro plugin patch | `plugin.json` and `.claude/scripts` mirrors (shared with host-workers 310, running: whichever lands later rebases), `maestro-task-status.cjs` and `maestro-sandbox-allow.cjs` (310 edits other functions), task-queue SKILL.md |

Decision (user, 2026-12-14): 312 runs with the "Backend - Simple" workflow.

### Merge plan, ninth batch (344; added 2026-12-18)

| Order | Task | Base | Version bump | Shared surfaces with siblings |
| ----- | ---- | ---- | ------------ | ----------------------------- |
| 1 | 344 maestro-update runs end to end in a sandboxed session | `main` (origin/HEAD) | Whoever merges bumps the maestro plugin patch, on the host (Docker worker: never bumps in its container) | `plugin.json`, generated `scripts/lib/*.cjs` + `.claude/scripts/` mirrors (shared with token-saving 342/346 and any open plugin task in other epics: whichever lands later merges the new main in its merge turn; a lib conflict is resolved with `pnpm refresh:runtime` + parity test), `maestro-sandbox-allow.cjs`, `maestro-report-reconcile.*`, `maestro-agent-forks.cjs`, `maestro-update/SKILL.md` + references |

No sibling in this epic. Runs as a Docker worker (`worker_runtime: docker`, manager approval on).

Decision (user, 2026-12-18, m012): 344 adds a pinned `report-reconcile` excluded command (installed plugin copy only) and raises the minimum protected plugin version to 0.16.117. Older installed copies count as unprotected until updated. This is accepted over printing a second `!` line.

344 committed `a4eb6bc1` and merged main `8de54466` as `44c9c722`. Its `tested` run was red on one test that already fails on main: test-hints-155 checks the tracked `.claude/handoffs/test/reviewer.md` against its seed, and eb7eaef8 changed only the tracked file. Decision (user, 2026-12-18): token-saving 342 fixes it, and 344 waits for 342 to merge. Note n001 was sent to token-saving asking for a reply on merge. Then give 344 a new merge turn with the new main commit. Merge turn released meanwhile.

### Handover (2026-12-13, manager maestro-mgr-26b3a118 closing)

- No workers are running and no reports are waiting. 301, 302 and 305 are merged and their workers are finished and cleaned up.
- 306 is ready but not started. The user already created its worktree (`/home/superadmin/gits/maestro-task-306`, branch `task-306`). Its commit grant is not written yet: run `ready`, then its prepare command (it finds the worktree and writes the grant), then launch.
- Post-mortem items p001–p012 wait until the user asks to review them.

## Follow-ups (remind the user)

- [x] (PR #25 merged; report run and shown to the user, applying is theirs) **After the 161+162 PR merges:** remind the user to run
  `node .claude/scripts/maestro-workflow-drift.cjs .` on this repo and apply what it lists with
  `update-workflow` or the app. Expected: `default` and `Tests` differ because this repo's
  `maestro.json` still uses the pre-`27e12e8` test FAIL labels (and may lack the "blocked" path).
  Not a code ticket: the seed is correct; this repo's config is stale. Keeping the old labels is the
  user's option.

## Decisions

- Parallel, not blocked: the two tickets edit different parts of `maestro-install.js` (161: a new
  formatter-ignore step and summary field; 162: one more script in the copy list) and different
  sections of the `maestro-update` skill. The merge order above covers the overlap.
- 162 also touches `apps/maestro/src/core/install.ts` (its install manifest must agree with
  `maestro-install.js`); 161 does not, so no new overlap.
- 162 (m002, escalated, user decided): the drift report compares loaded skills and skill-node ids
  only, not referenced skills, since those are seeded from each project's own tag/skill maps and
  would flag every fresh install. The omission is documented in `references/workflow-drift.md`.
- Final `maestro-update` step order after both merge: 161's formatter step 7, 162's drift step 8,
  Report step 9; versions 0.13.28 (161) then 0.13.29 (162).
