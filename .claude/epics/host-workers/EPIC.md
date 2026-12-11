# Epic: host-workers

## Goal

A worker that runs on the host, in its own linked worktree, can do a whole task reliably (start, commit, hand work between its agents), and the docs say plainly what it can reach, so the user knows when to choose it over a Docker worker.

## Scope

Split from `containerized-workers` on 2026-12-11 (user).

In: the host worker's commit flow (293), its channel files and worktree protections (294), preparing and launching it in an ignored-mode project (222), the documentation of what it can reach (291), Code Mode on the host (234).

Out: isolating a host worker from the main checkout (shown not to be possible with settings, see Decisions); the Docker runtime; the protected copy of Maestro's scripts and hooks (289 and 290, which stay in `containerized-workers`).

Cross-epic: `containerized-workers` 292 is blocked by 222 and 294. 288, 289 and 290 there change the same scripts. `multi-epic-coordination` 212 changes `maestro-task-status.cjs`, the manager skill and maestro-architecture.

## Decisions

- **Docker is the isolated runtime; a host worker is not isolated (user, 2026-12-11).** 291 is documentation only. The evidence is in 291's Manager direction and in `.claude/epics/containerized-workers/probe-291/` (the folder stays there, tickets point to it).
- **Session state stays in the worktree, with a pointer in main (user, 2026-12-11; design `074`).** Asked twice, kept twice. Only shared records (tasks, claims, epics, channels, metrics, logs) go to main.
- **Hold on host workers (user, 2026-12-11):** no host worker starts until 293 merges, then only for trusted tasks. Until 294 also merges, a host worker's hand-offs between agents may fail.
- The tickets here are built by Docker workers (`worker_runtime: docker`). Anything that needs a real host worker is a step for the user, named in the done report.

## Merge plan

| Order | Task | Base branch | Version bump | Shared surfaces with siblings |
|---|---|---|---|---|
| 1 | 293 (added 2026-12-11 with the user, from 291's probe and the plan-reviewer's re-read F11) a host worker's commit takes 218's fallback on the real `couldn't set 'refs/heads/task-NNN'` error; probe round 3 showed the fallback works live; needs the user's host run of `advance-branch-218.test.ts` before its merge, because its bubblewrap cases are skipped in the container | main (origin/HEAD) | bumps plugin.json patch | `maestro-task-status.cjs` (prepare message, maybe grant) and mirror, orchestrator template and rendered SKILL.md, `maestro-manager/SKILL.md`, task-claims notes, `advance-branch-218.test.ts`, plugin.json; parallel OK with 294, merge order 293 then 294, which rebases; blocks 222. 212 also changes `maestro-task-status.cjs`, the manager skill, maestro-architecture and plugin.json: whoever merges second rebases |
| 2 | 294 (REWRITTEN 2026-12-11 with the user) a host worker's channel lanes are written, stamped and read in main, and a session started in its worktree gets the `worktree` block (file-tool guard and note); session state stays in the worktree; takes over 292's part 4 | main (origin/HEAD) | bumps plugin.json patch | `handoff-channels.ts`, `maestro-task-status.cjs`, subagent-log and inject hooks, generated libs, mirrors, maestro-architecture skill, plugin.json; merges after 293, rebases and rebuilds libs; blocks 292 |
| 3 | 222 a host worker can be prepared and launched in a project installed in ignored mode (what 244 left open) | main (origin/HEAD), after 293 merges (blockedBy) | bumps plugin.json patch | `maestro-task-status.cjs` (prepare path), `worktree-footprint.ts`, `maestro-worker-runtime.cjs` (check), `maestro-manager/SKILL.md`, task-queue skill, plugin.json; rebases onto 293, and onto 294 when that merged first; blocks 292 of containerized-workers |
| 4 | 291 (REWRITTEN 2026-12-11 with the user after three probe rounds and a second plan review: documentation only) the docs say a host worker is not isolated from the main checkout and a Docker worker is the isolated runtime, and record what the probe showed | main (origin/HEAD), after 293 merges (soft order) | bumps plugin.json patch | sandbox.md, `maestro-manager/SKILL.md`, task-queue, maestro-architecture and guard-design skills, plugin.json; blocks nothing |
| 5 | 234 host workers get code mode only if a live check shows the host sandbox and deny rules apply inside a REPL snippet; then a path-based rule for REPL file writes; else stays Docker-only with the reason recorded | main (origin/HEAD), after 231 and 237 merge (blockedBy) | bumps plugin.json patch | `approval-guard.ts`, `repl-code.ts`, `worker-runtime.ts`, maybe the /maestro page, maestro-architecture hooks, libs and mirrors, plugin.json; overlaps 232 and 233 (hooks.md, version, libs): whoever merges second rebases |

**Order (user, 2026-12-11):** 293, then 294 (they may run side by side). 222 and 291 after 293. 234 in any order: its first step is a live check the user runs.

**Starting workers:** `ready` lists oldest first, so it marks 234 and 291 `[spawn]` before 293 and 294. Follow this table instead: offer 293 and 294 first, and 291 only once 293 is merged. The user has approved starting 293; they have not yet answered about 294. The worker cap (`max_parallel_workers`, 2) counts per epic, not across epics.

Every open plugin task of every epic also changes `plugin.json`, the generated libs and their mirrors: whoever merges second rebases, rebuilds the libs and takes the next patch version. After each merge the merger re-runs the full suite on the merged result, and the user runs `! pnpm refresh:runtime`.

## Probe record (moved from containerized-workers)

**291 step 0 (2026-12-11):** the manager prepared the host probe in `probe-291/` (setup.cjs, PROMPT.md, cleanup.cjs; throwaway worktree `maestro-task-991` on `task-991` with the narrow settings). The user runs setup and a probe session with their real login, then the manager writes the result into 291's Manager direction and spawns 291. No other workers were started meanwhile (the user did not pick any). Round 1 result (`probe-291/result.md`, r197 acked as probe-only): CONTRADICTS the plan: the probe session's sandbox listed the whole `MAIN/.git` as writable although the narrow settings granted only the worktree's own git paths, and `git -C WT branch probe-991-other` succeeded (another branch ref written). Source of that entry unknown (assumed: Claude Code adds the common git dir for a linked worktree, unverified). The claude-tools `guardrails:scope` hook refused most main-path commands first (incl. read-only `git -C MAIN log` and the Write tool on shared records), so the sandbox itself was not tested there. Commit blocked by the landing gate because the probe had claimed 291 first; channel hand-off untested as a result. Session pointer written only in the worktree's `maestro_sessions`, none in main; claim succeeded but release found no claim. `just verify` with unix sockets off: one failure only, 281's test using a hardcoded `/tmp` (EROFS), no socket failures. Side finding: an empty read-only `.git/config.lock` appeared at 16:48 during the probe session (likely the recurring watch item's creator: a sandboxed session with `.git` writable). Round 2 (`result2.md`, guardrails hook off) recorded in 291's Manager direction: the worktree session's sandbox also carried main's `settings.local.json` grants (`~/gits`, pnpm store, herdr, worker caches) and Claude Code's own whole-`MAIN/.git` grant, so `update-ref` of main, a new branch and main source writes all succeeded; narrowing the worktree's settings file cannot narrow a host worker. Confirmed: `.git/config.lock` is Claude Code's sandbox placeholder left on disk (reappeared 17:23). Awaiting the user's decision on 291's plan.

**291 held (user, 2026-12-11, after the plan-reviewer's re-read of both probe rounds):** not built as written. Split: 293 and 294 (above), then probe round 3 (the user runs it) to test write denies in the worktree's file and where the grants come from. Denies hold: 291 is rewritten around them. They don't: 291 becomes documentation, Docker is the isolated runtime, and the user decides on lifting the host-worker hold and unblocking 222.

**Probe round 3 and decision (user, 2026-12-11, after a second plan review):** the broad denies on main and its `.git` fail, because they also block the shared records and the task's own commit; the commit fallback works live. 291 becomes documentation only and 294 is rewritten. Session state stays in the worktree: the user was asked again and kept it. The hold on host workers stays until 293 merges, then is lifted for trusted tasks only; until 294 also merges, a host worker's hand-offs between agents may fail.
