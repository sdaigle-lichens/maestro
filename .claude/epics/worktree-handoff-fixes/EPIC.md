# Epic: worktree-handoff-fixes

## Goal

Fix the Maestro plugin gaps found by the acces-portail-email walking-skeleton post-mortems: worktree channel paths, clean-tree check before merge, git-excluded dirs in worktrees (163); testing-step re-verify (164); data source of displayed numbers and a complete post-mortem digest (165). Plus the seed's manager-review label aligned with the app (166), and no false hand-off issues on an agent's interim stops (160).

## Scope

In: items 1, 2, 3, 6, 7 and 8 of the forwarded fixes (epic-01-manager, from the walking-skeleton
003/004 post-mortems, Maestro 0.13.27), 166 (from the workflow drift report on this repo), and 160
(from the code-graph task 075 post-mortem; it also owns item 4).

Out:
- Item 5 (ask for dependency installs at claim time): user decision, it is a sandbox matter.
- 164's background-work stop half: item 4 (a stop with live background work taken as the final
  report) belongs to task 160, now in this epic. 164 was narrowed and retitled to the re-verify fix only.
- The missing payload on a resumed run (task 156 already covers it).
- Installed dependencies in worktrees (task 135); 163 covers only git-excluded directories.
- Migrating existing projects' manager-review labels (166 changes the seed only; the drift report
  tells projects).

## Merge plan

| Order | Task | Base | Version bump | Shared surfaces with siblings |
| ----- | ---- | ---- | ------------ | ----------------------------- |
| 1 | 163 worktree channels, clean-tree check, excluded dirs | `main` (at or after `41b8ce5`, plugin 0.13.32) | Worker bumps patch on its branch | `plugin.json`; `scripts/lib/*.cjs` (generated) and `.claude/scripts` mirrors; the orchestrator template (rendered STEPS/HANDOFFS); `maestro-inject-agent-context.js` (also changed by task 159, already on `main`) |
| 2 | 164 testing re-verify | same | Worker bumps patch; on rebase, the next patch above the last merge | `plugin.json`; generated libs and mirrors (handoff defaults) |
| 3 | 160 interim-stop hand-off flags | same | same | `plugin.json`; generated `maestro-session.cjs` and its mirror; `maestro-subagent-log.js`; the hand-off concept notes |
| 4 | 165 to-maestro-tasks data source, full post-mortem digest | same | same | `plugin.json`; post-mortem script mirrors; must merge after 160, whose interim-stop signal its digest respects |
| 5 | 166 seed manager-review label | same | same | `plugin.json`; generated `maestro-seed.cjs` and its mirror |
| 5b | 168 maestro-architecture re-review and stamp | `main` | No bump (docs only) | `.claude/skills/maestro-architecture/` (also 167's and standalone 169's concept notes); before 167 |
| 6 | 167 Backend workflow: defect class, grammar, test→refactor edge | `main` after 165 and 166 merge (`blockedBy`) | No bump (no `plugins/` change) | this repo's `.claude/maestro.json`, `.claude/handoffs/{backend/test,test/backend}.md`, `.claude/agents/test.md`, rendered orchestrator; changes the shared setup, so other epics' managers get a note before merge |
| 8 | 198 near-miss HANDOFF labels | `main` (default branch) | Worker bumps patch; on rebase, the next patch above the last merge | `plugin.json`; generated libs and mirrors; orchestrator template; hand-off concept notes. Overlaps containerized-workers' 188 and multi-epic-coordination's 193: later merge rebases. Changes how every workflow routes: note other epics before merge |
| 7 | 197 worktree channel writes not denied by the classifier | `main` (default branch) | Worker bumps patch; on rebase, the next patch above the last merge | `plugin.json`; generated libs and `.claude/scripts` mirrors; installer allow rule and `.claude/settings.json`; channels and installing-maestro concept notes. Overlaps multi-epic-coordination's 195 (running) and 196 (waits for 195) on `plugin.json`, generated libs and likely the orchestrator template: whichever merges second rebases, rebuilds and re-bumps |
| 9 | 208 seed fallback + handoff-id helpers (refactor, no behaviour change) | `main` (default branch) | Worker bumps patch; on rebase, the next patch above the last merge | `plugin.json`; generated libs and `.claude/scripts` mirrors. Overlaps any other epic's open plugin task: whichever merges later rebases, rebuilds and takes the next patch |

All five run in parallel (no `blockedBy`). A later one rebases onto `main` after the earlier one
merges, takes the next patch version, and rebuilds generated files (`pnpm refresh:runtime`, parity
test) instead of hand-merging bundle text, then re-runs the full suite on the rebased commit. The
only hard order is 160 before 165.

After the epic: task 157 (no epic, blocked by all five) runs standalone once they are merged.

## Decisions

- Ready to start: PR #25 (161+162) and PR #24 (158–160) are on `main` at `41b8ce5`.
  No worker was spawned on the queueing machine (user); the epic was handed over and
  `maestro-mgr-82f98516` took it as manager on 2026-11-07.
- Three tickets, not one (user, at queueing): the urgent 163 shouldn't wait on the rest.
- 164's re-verify requirement stays project-agnostic (user): "the project's own format, lint and
  type checks", no tool or command names.
- 164 narrowed (manager, after PR #24 landed task 160): its background-work stop half duplicated 160.
- 163's clean-tree check: clean-checkout verification vs a narrower ignored-file check is left to
  that task's design step; a manager review only checks it stays project-agnostic.
- 160 joined the epic (user, 2026-11-07); 157 runs standalone after it, and task 149 with its
  freebuff-reviewer epic was cancelled.
- 160's interim signal (user, 2026-11-08, after manager escalation m004): first accepted as is in
  160's human review, then changed by the user to option 2: a final stop with no HANDOFF line
  (plain-text end, or never resumed) must still be flagged; only true interim stops go unflagged.
  The log marks an interim stop `interim: true`, documented in handoff-contract.md,
  session-state.md and the log-view hook-writers.md; 165's digest reads that field.
- 163 + 164 land together (user, 2026-11-09): 163 was merged into the checked-out
  `task-164-testing-step-reverify` branch instead of `main` (merge commit faf8bb6), because the main
  checkout was left on 164's branch. The user kept it: rebuild the generated files, parity and full
  suite on that branch, then bring `main` up to it as one step under 0.13.33. 160, 165 and 166 rebase
  onto that `main` and take the next patch.
- 167 joined the epic (user, 2026-11-09), from the team meeting on 160, after a manager review:
  kept defectClass, the written grammar and a mechanical test→refactor edge; dropped the narrower
  FAIL rule with documentedLimits and the one-probe-file rule; this repo's setup only, plugin seeds a
  separate follow-up.
- Epic complete (2026-11-09): all seven tasks merged; final `main` at db2ee3c (167), `pnpm verify`
  green on it (3111 passed, 5 skipped). 167's defect-class comparison uses an append-only ledger
  (`.claude/channels/<scope>/defect-classes.md`), because retired payloads are overwritten each round;
  it is enforced by @test's prose only. Left for later: standalone 169 and 157; reports from
  different tasks can share an id (166 and 167 both got r009), a candidate ticket.
- Epic reopened (user, 2026-11-29) for task 197, from note n001 (multi-epic-coordination, task 194's
  r003): worktree agents' channel-payload writes were denied by the permission classifier. Written
  but not to be started until the user says so. Started (user, 2026-11-30, via note n002 and
  confirmed here) in parallel with multi-epic-coordination's 196; merge order is whichever lands
  first, the later one rebases, rebuilds and takes the next patch (main at 0.15.26 after 195).
  196 merged first (f761427, 0.15.27, note n003): 197 rebases onto it, rebuilds and takes 0.15.28.
  containerized-workers' 188 runs in parallel and merges after 197 (user, note n004): when 197
  lands, send that epic's manager a note.
  197 merged (2026-11-30) as f161d7f (task commits 85aa42b, f35b710; plugin 0.15.28), VERIFY PASSED
  on the merged result; the user ran `pnpm refresh:runtime` on the host. Cause per r011: the old
  `Write(...)` rule never matched (file rules are checked as `Edit`), and a single leading slash
  anchored at the worktree. Not reproduced against a live classifier; the next worktree run is the
  check. All other epics were noted before the merge; containerized-workers was told it landed. It shares `plugin.json` and the generated libs with
  multi-epic-coordination's open tasks: whichever merges later rebases, rebuilds and takes the next
  patch. The end boundary already ran, so it needs `--force` to run again after 197.
- 198 joined (user, 2026-11-30, from 197's r011): a near-miss HANDOFF label is routed when exactly
  one edge of that agent fits (same verdict), and reported; ambiguous or no fit still asks the user.
  Not started. Blocked by containerized-workers' 191 (user, 2026-11-30): no two tasks sharing
  `plugin.json`, generated libs or the orchestrator template run at once; 198 starts after 191 merges.
  197's other suggestion (a `landing.regenerate` entry for `scribe-output/`) was dropped:
  `scribe-output/*.ast.json` is already in `landing.regenerate`; 197's rebase stopped because the
  hand-written SKILL.md `last-update` stamps also conflicted, which no regenerate command can rebuild.
  191 merged (d97cee5, 0.15.30, note n005). 198 then waits for containerized-workers' 187 (user,
  2026-11-30): they share `plugin.json` and the generated `maestro-session.cjs`. Agreed order: 187,
  then 198 (their 199 may run alongside, it changes no files when its checks pass), then their 200,
  which also may change the orchestrator template. Sent to containerized-workers as a note; when 198
  lands, note them so 200 can start.
  187 merged (5c04495, 0.15.31, note n006): 198 is ready; it rebases, rebuilds and takes 0.15.32.
  It also shares `land-the-task/SKILL.md` with 187. Then their 199 merged (0911dab, 0.15.32,
  note n007; worker runtime only), then their 201 (8264334, 0.15.33, note n008; epics.ts,
  landing-guards.ts, worker-runtime.ts, generated libs, manager skill; not the orchestrator
  template): 198 takes whatever patch is next on main when it lands (0.15.34 or later).
  198 started (user, 2026-12-01; worker worktree-handoff-fixes-198, pane wR:pR, Sonnet), in
  parallel with containerized-workers' 204: shared only plugin.json, generated libs and perhaps
  separate parts of the orchestrator template. Preferred order: 198 merges first, 204 rebases.
  m009 on-track. r012: done on task-198 at c833103 (rebased on be0cc30, verify green, plugin
  0.15.35), not merged; cause of the short label inferred (not told to copy the label whole).
  Pre-merge routing note sent to all seven other epics. 198 merged (2026-12-01) as 7fa93f1 (task
  commit c833103; plugin 0.15.35); manager's parity on merged main 44/44. 198's task text corrected
  (it had named the reviewer's Tests-workflow label as the test→backend edge). containerized-workers
  noted (n012): 200 can start, 204 rebases. Epic complete again. Since 187, a worker on a manager-routed stop
  must get APPROVED from approval-check before `git commit`/`git merge` (approval-guard gate).
  End boundary ran after 198 (2026-12-01, `boundary/end-1/`): refactor-scout gave 5 advisory
  proposals (seed.ts, handoff-payload.ts, handoff-check.ts) for the user to sort through. The user
  took #2 (one implAgents fallback in seed.ts) and #3 (reuse splitHandoffId/handoffId in
  handoff-payload.ts) as task 208. 208 started (user, 2026-12-01) in parallel with
  containerized-workers' 200 (shared only plugin.json and generated libs): 200 merges first, 208
  rebases, rebuilds and takes the next patch. 208 merged (2026-12-01) as 7e92ddf (task commit
  e84bbb5, plugin 0.15.38); merged tree identical to e84bbb5, verify green there (4851 tests). The
  worker's sandboxed rebase stopped half done; task 209 covers it. Epic complete again; the end
  boundary already ran after 198 (re-run only with `--force`). Declined (user, 2026-12-01); the scout has
  no memory of declines, so dismiss these on sight if it proposes them again:
  - seed.ts `successChain(seq)` / edge-builder helper for the repeated success-chain loop: a
    one-line loop, `sideTracker` is already shared; cosmetic.
  - handoff-payload.ts shared assembler for `payloadRequirement` / `testHintRequirement`: a
    "head, blocks, lines" helper reads worse than the two texts it replaces.
  - handoff-check.ts helper for the repeated "The subagent ended HANDOFF: " message prefix in
    `checkRoute`: message text only; full messages read better inline.
  The user ran the worker-image prune on the host.
- 197's absolute channel rule (user, 2026-11-30, after manager escalation m007, option b): it goes
  in the gitignored `settings.local.json`; the committed `settings.json` keeps only the portable
  `Edit(/.claude/channels/**)` rule, so no machine path lands in a shared file.
- 166 (user): the seed adopts the app's "manager requested direction change" label, not the other
  way round. This repo's `maestro.json` already uses it.
