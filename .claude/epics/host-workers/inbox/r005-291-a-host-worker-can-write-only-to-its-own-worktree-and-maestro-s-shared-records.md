# Report r005: 291-a-host-worker-can-write-only-to-its-own-worktree-and-maestro-s-shared-records.md

- Task: 291-a-host-worker-can-write-only-to-its-own-worktree-and-maestro-s-shared-records.md
- Written: 2026-12-13T02:59:15.387Z
- From session: host-workers-291

# 291 done report

## Outcome

Documentation only, as decided on 2026-12-11. The published docs, the manager skill and two script messages now say a host worker is not isolated from the main checkout, what it can write (observed on Linux with the Claude Code version of 2026-12-11) and what was not tested, and that a Docker worker is the isolated runtime. No behaviour change: the prepare command's grant, the guards and the Docker launcher are untouched. Plugin 0.16.62.

## Commit

9b0398b4a820f49257cbb743cf8ce5b794aff531 on task-291, directly on main 58bc5d0a (rebase was a no-op).

## Verified

`maestro-task-status.cjs tested --base 58bc5d0a` ran `pnpm verify` on 9b0398b4:
- Inside this session's sandbox: RED, one test (`worktree-broken-registration-281.test.ts`, `mkdir: Read-only file system` on its fixed `/tmp/maestro-recover-task-281` path). That is the probe's finding 7, in a test this task does not touch.
- Run by the user outside the sandbox: GREEN, recorded for 9b0398b4 (log `.claude/logs/verify-20261213T024759.log`).
Full verification green on it.

## Places searched and changed

Searched: `git grep -P -i` over the whole repo (generated libs, `.claude/scripts` mirrors, the task queue, the lockfile and svg files excluded). Patterns included host worker/runtime/session, isolat, confin, contained, boundary, "own (git) worktree", "only ... worktree", "main checkout ... read-only/untouched/protected", "cannot write/touch/move", "loads only", "this worktree only", "commit grant", "stays inside", "limited/restricted to". The reviewer repeated the search independently over `plugins/`, `docs/`, `README.md`, `apps/maestro/src` and `apps/maestro/docs`.

Changed:
- `plugins/maestro/skills/maestro-install/references/sandbox.md`: new section "A host worker is not isolated from the main checkout"; the write guard qualified (it applies only once the worker has claimed its task, and never reads shell commands).
- `plugins/maestro/skills/maestro-install/references/herdr.md` section 5 (in scope per manager verdict m001): host worker not isolated, at the point where the runtime is chosen; the Docker mount list matches `workerMounts`; the branch-ref limits are stated (the hook guards git commands only, and the default branch's ref file is read-only only when origin/HEAD names it and the file exists at launch).
- `plugins/maestro/skills/maestro-manager/SKILL.md`: a "not isolated" paragraph at worker launch, Docker named as the isolated runtime, an untested "cannot commit" removed, and the same branch-ref overstatement corrected in "Merging a containerized worker's task" (older than this task).
- `plugins/maestro/scripts/maestro-task-status.cjs`: the prepare output no longer says "this worktree only"; comments corrected, including the false "loads only this file".
- `plugins/maestro/scripts/maestro-inject-agent-context.js`: the subagent note says "its own git worktree", not "an isolated worktree".
- Developer skills: `guard-design` holds the probe record (observed, inferred, unproven, not tested, rejected approaches, with platform and date); `task-queue` (`epics.md`: the false "a session in the worktree loads only that file" is fixed; `task-claims.md`; `SKILL.md`), `maestro-architecture` (`SKILL.md`, `session-state.md`) and `workers-and-landing` link to it. "Worktree isolation (074)" headings are renamed "Worktree separation".
- Tests: new `worker-docs-291.test.ts` (relative links between the three pages resolve); message assertions in `worker-worktree-204.test.ts` and `worktree-isolation.test.ts`.

Left alone on purpose: `/maestro` page runtime text (does not imply isolation); `epics.ts` "loads that worktree's own settings" (true, no "only"); `worktree-write-guard.ts` (already states the Bash limit); texts that already say the host is permission-level, not isolation (`land-the-task`, `manager-approval.ts`, `install.ts`, `types.ts`, `approval-guard.ts`, `shared/ipc.ts`, `maestro-approval-guard.js`); `.claude/epics` and `.claude/maestro-tasks` (historical records).

## Findings

- @test got only a 2KB preview of its starting context; the saved full copy was unreadable from the sandboxed shell, so it never saw its routes (answered to the manager for 294's check).
- The full suite cannot go green inside a host worker's sandbox while `worktree-broken-registration-281.test.ts` writes a fixed `/tmp` path (probe finding 7). No ticket created; suggest one.
- The developer skill edits came after the reviewer step; the main session read all four skills' diffs and had one unsupported sentence removed ("the host-worker hold stays"). The scribe stamped the four skills with major version bumps, its tool's default.

## Post-mortem

p002 (high): truncated injected context for @test. p003 (low): first-round docs overstated two protections, one review loop.

## Suggested ticket changes

A new ticket: `worktree-broken-registration-281` (and `recoveryCommands` in `core/worktree.ts`) should use a temp folder under TMPDIR, so the full suite runs green in a sandboxed host worker.
