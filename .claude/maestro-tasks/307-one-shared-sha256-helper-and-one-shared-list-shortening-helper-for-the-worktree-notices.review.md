# 307 — manager review brief (round 1)

## Goal

Behaviour-preserving tidy-up: one exported sha256 helper instead of three private copies, and one list-shortening helper behind worktree-footprint's four "first N, then K more" notices. Plugin libs rebuilt, patch bump.

## Deviations

None from the ticket. `stampName` in shared-stamp.ts now also calls the shared `sha256(text).slice(0, 20)` (same value; the 191 twin test still compares it with maestro-tasks.cjs).

## Decisions

- sha256 lives in `apps/maestro/src/core/shared-stamp.ts` (imports only crypto/fs/path, no node:sqlite). Task 211's only module, `hook-registrations.ts`, is import-free by design (renderer use), as are `text.ts` and `sync-decision.ts`; `fs-scan.ts` is directory walking. So no new module was created.
- Out of scope and left alone: truncated createHash uses in manager-approval, worker-runtime, agent-fork-record; install.ts keeps createHash for its streaming manifest hash.
- List helper is private to worktree-footprint.ts: `shortenList(items, limit, "inline" | "lines")`.

## Touches

- apps/maestro/src/core/shared-stamp.ts, install.ts, handoff-sync.ts, report-sync.ts, worktree-footprint.ts
- apps/maestro/test/core/shared-helpers-307.test.ts (new)
- plugins/maestro/scripts/lib/maestro-epic.cjs, maestro-session.cjs, maestro-worker-runtime.cjs (generated)
- plugins/maestro/.claude-plugin/plugin.json 0.16.69 -> 0.16.70

## Sibling impact

containerized-workers 213 also touches install.ts, a shared helper module, the libs and plugin.json; host-workers 300/304 touch plugin.json. Whoever merges second rebases and takes the next patch, as the ticket says. 213 may want to import `sha256` from shared-stamp.ts instead of adding its own.

## Questions

None.

## Commit stop (proposed)

Commit on task-307 in /home/superadmin/gits/maestro-task-307, base ba108e56. Message:

```
refactor(core): one shared sha256 helper and one list-shortening helper for the worktree notices (task 307)

sha256 is exported once from shared-stamp.ts (node built-ins only) and imported by
install, handoff-sync and report-sync; worktree-footprint's four "first N, then K more"
notices go through one private shortenList with byte-identical output. Plugin libs
rebuilt, .claude/scripts mirrors refreshed, maestro plugin 0.16.69 -> 0.16.70.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Files staged by path: apps/maestro/src/core/{shared-stamp,install,handoff-sync,report-sync,worktree-footprint}.ts, apps/maestro/test/core/shared-helpers-307.test.ts (new), plugins/maestro/scripts/lib/{maestro-epic,maestro-session,maestro-worker-runtime}.cjs, plugins/maestro/.claude-plugin/plugin.json, .claude/scripts/lib/ mirrors of the same three libs, .claude/maestro.json (runtimeVersion 0.16.70 from refresh:runtime), .claude/skills/task-queue/SKILL.md and scribe-output/task-queue.ast.json (scribe).

## Merge stop (proposed)

Merge task-307 at e12e6416 (rebased onto main f15364aa, 0 behind) into main with --no-ff; worktree and branch removed afterwards. merge-plan: READY, merges=clean; one step, `maestro-task-status.cjs merge 307-...` (sandbox-blocked here, so the user runs it with `!`). Bookkeeping it commits on its own: the epic inbox files m005/r015/r016, agent-hand-offs and containerized-workers state.json, n035, this review file, status.json.

Verified on e12e6416: `pnpm verify` via `tested --base f15364aa`, exit 0, recorded GREEN — full verification green on it. The merge skips its own run when the merged code is identical.

(Commit stop, earlier) Verified: on the uncommitted tree — typecheck clean; affected vitest files green (9 files, 278 tests at @test; 7 files, 227 tests at @reviewer); parity test 44/44 after pnpm refresh:runtime; eslint and prettier clean on changed files. Full verification left to the landing (the `tested` run after the rebase).
