# Epic: multi-epic-coordination

## Goal

Managers of concurrent epics coordinate merges and decisions without a manager-of-managers; landing a task is automated, keeps main clean and is swappable (direct merge or pull request); the user answers workers' approvals from the manager session.

## Scope

- Depends on epics: containerized-workers (only for merge order of shared files: 185, 190 merge first).
- Covers: clean-main landing and a recorded landing result (192); a pull-request landing skill (193); workers' approvals answered in the manager session (194). Later, after a design pass, not yet ticketed: a cross-epic merge queue (every manager sees other epics' in-flight tasks; overlapping tasks merge in an order set by a rule; an open PR counts as in flight), then decision broadcast to affected epics with opt-in auto-opening of a closed manager.
- Owns: the landing-result record in status.json, the single landing-skill setting, `approvals_in_manager`.
- Expansion: now for 192–194; the merge queue and decision broadcast are deferred until their design pass.
- Out: a manager-of-managers; a listener for PR merges (the user tells the manager).

## Decisions

- No manager-of-managers. Managers coordinate through shared state every manager reads; messages only for decisions.
- Merge approval stays with the user (host workers) or the manager under `manager_approval` (Docker workers only). No auto-approve setting.
- Landing is one swappable skill, chosen with a single-choice dropdown (never two at once): `land-the-task` merges, `land-the-task-with-pr` opens a PR through a configurable PR skill (default `git:create-pr`, separate `git` plugin; the user makes it invocable and adds a base-branch argument). Maestro passes its default branch (origin/HEAD) as the base.
- A PR merge is reported by the user to the manager, which runs `mark-merged` after the user has pulled.
- `mark-merged` on a `pr-opened` task accepts the PR's head commit or the commit it landed as (squash or rebase merge, e.g. `--merged-as <sha>`). Either way, that commit must be reachable from the local default branch (decided in 192; 193 uses it).
- Clean-main paths, lock files and regenerate commands are project config, never code-graph's layout hard-coded in Maestro.
- `approvals_in_manager` is opt-in; on the host its forgery protection is permission-level (deny rule + guardrail), not isolation.

- **Spawn hold (user, 2026-11-29):** start no more tickets after 192 and 194, so 193 and 195 are not offered or spawned even when `ready` marks them `[spawn]`, until the user lifts this.
- **195 next (user, 2026-11-29):** lifted for 195 only: offer it once 194 is merged and verified on the merged result, so faster verification helps the tasks after it (containerized-workers 188, 191, 187 included). 193 stays on hold.
- **196 started (user, 2026-11-30):** after 195 merged as 612ef90. 193 still on hold.
- **212 waits for containerized-workers 216 (user, 2026-12-01):** do not spawn 212 until 216 is merged and verified, so 212's Docker worker can run the full suite in its container. 212 then rebases onto 216 (216 takes plugin.json 0.16.4, so 212 takes 0.16.5; `pnpm refresh:runtime`). 216 touches no `land-the-task` text (containerized-workers manager, n018 reply). Not a `blockedBy` edge; `ready` still marks 212 `[spawn]`.
- **No extra validation rounds (user, 2026-12-11):** when the user runs the merge and reports the suite green on the merged result, that is the verification; the manager does not rerun it.
- **212 merged (2026-12-11)** as 7d22966f, verified by the user's suite run.
- **212 hold met (2026-12-11):** 216 merged as 0e4b1d9; 218 and 282 also merged since. 212 now blocks containerized-workers 213 and 288 (n016); 288 relies on 212's recorded container-rebase check. 215 closed without work (r015; covered by manager-worker-messaging 248).

## Merge plan

Base: main (origin/HEAD). Each host task bumps plugin.json itself; a later merge rebases and re-bumps. A Docker worker (212, 215) never rebases or bumps in its container: the host merge does both (n014, 2026-12-08).

| Order | Task | Base | Version | Shared surfaces |
| --- | --- | --- | --- | --- |
| after containerized-workers 185 and 190 | 192 clean-main landing, landing result, single landing skill | main | patch | `maestro-task-status.cjs`, `landing-guards.ts`, `config.ts`, `types.ts`, `routes/maestro.tsx`, `land-the-task`, orchestrator template, manager skill, `.claude/maestro.json`, generated libs, plugin.json; containerized-workers 188 and 191 merge after it and rebase |
| after 192; runs in parallel with containerized-workers 209, merges after it | 193 land-the-task-with-pr | main | minor | new skill, `land-the-task`, manager skill, template, config/types/page, plugin.json; shares plugin.json, generated libs/mirrors and the manager skill with 209, so 193 rebases onto 209, runs `pnpm refresh:runtime` and takes the next minor |
| after 192 (190 merged); before containerized-workers 188, 191, 187 | 194 approvals_in_manager | main | minor | `human-review-gate.ts`, `manager-approval.ts`, `epics.ts`, gate hook, new approval-guard hook, install/uninstall, worker-runtime and sandbox-allow scripts, `land-the-task`, config/types/page, template, manager skill, generated libs, plugin.json; containerized-workers 188, 191, 187 rebase onto it |
| after 195 (blockedBy) | 196 resume from a pushed branch; a late manager verdict replaces the fallback human review (from 194's post-mortem) | main | patch | worktree command, `human-review-gate.ts`, `maestro-task-status.cjs`, generated libs, orchestrator template, manager skill, plugin.json; overlaps 193, so whichever merges second rebases and re-bumps |
| after 194 | 195 faster full verification (added at the user's request, outside the epic's original scope) | main | patch if plugins/ changes | `apps/maestro/test/**`, `vitest.config.ts`, root `package.json`, `turbo.json`, `justfile`, lint/prettier config, plugin.json; rebases onto 192 and 194 |
| merged 298fc06 | 211 dev-stub hook list, shared scout helpers | main | patch | install, scout helpers, generated libs, plugin.json |
| merged b6d82f0 | 210 epic end scope from landing commits; mark-merged cleans up a PR task | main | patch | `maestro-task-status.cjs`, `epics.ts`, generated libs, manager skill, plugin.json |
| after 210 (blockedBy, merged) and containerized-workers 216 (user hold) | 212 one merge approval, merge sequence owned by `land-the-task` | main | patch | `landing-guards.ts`, `maestro-task-status.cjs`, `verify-command.ts`, `land-the-task`(-with-pr), manager skill, generated libs/mirrors, plugin.json; blocks containerized-workers 213; shares version and mirrors with containerized-workers 218 (commit grant fix, after 216): whoever merges second rebases |
| after 212 (blockedBy) | 215 sandboxed sessions write the project's worker transcript folder | main | patch | `install.ts`, `worker-runtime.ts`, `maestro-install.js`, `installing-maestro` skill, generated libs/mirrors, plugin.json |
