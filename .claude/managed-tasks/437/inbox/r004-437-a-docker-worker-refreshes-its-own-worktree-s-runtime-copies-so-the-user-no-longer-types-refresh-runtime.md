# Report r004: 437-a-docker-worker-refreshes-its-own-worktree-s-runtime-copies-so-the-user-no-longer-types-refresh-runtime.md

- Task: 437-a-docker-worker-refreshes-its-own-worktree-s-runtime-copies-so-the-user-no-longer-types-refresh-runtime.md
- Written: 2027-01-02T00:47:02.908Z
- From session: task-437

Outcome: done
Task: 437 (task-437). Commit: 6619a5ea742881cbd38d7e5e5d814c4d3838f6b1 (on b396bccf), 42 files.
Plugin version on branch: 0.16.197. Main is also 0.16.197 (464 merged), so the merge turn must re-bump it before its refresh.

## First step (the real command, once, unchanged branch)
`pnpm refresh:runtime` in the container: not refused by auto mode or any hook. It ended with exit 1: EBUSY on rename '.../.claude/settings.local.json.2035.7bc4be8b484a.tmp' -> '.../.claude/settings.local.json' (the ticket's case 2). `git status --short` afterwards: clean (empty).

## Live check (new script, this container, this worktree)
run 1: exit 0, no host run needed. run 2: exit 0, changed nothing. parity.test.ts: 44/44 passed. No host refresh used.

## Checks on the final tree (58ac4855 = the committed content, plus a 3-line scribe doc edit)
- `just affected-tests` (by @test): exit 0, 351 files, 8382 passed, 0 failed, 18 skipped.
- `just typecheck` exit 0. `just lint` and `just check` exit 0 (by @reviewer).
- refresh-container-437.test.ts: 16 passed (container vs host tracked-file comparison, settings/excludes/hooks byte-identical incl. unreplaceable settings.local.json, exit 0 for a plain script change, exit 2 with the host command on a settings.json change, refusal of the main checkout and of a foreign worktree, conflict-marker refusal, host mode and other installer callers unchanged).
- merge-trust-288 tests unchanged and passing.
- Cold review (guarded: worker-runtime.ts, maestro-task-status.cjs, merge-turn-gate.ts): SUCCESS on round 3. Final @reviewer: SUCCESS.
- full verification left to the landing.

## Findings / suggested follow-ups
- plugins/maestro/scripts/maestro-check-runtime.cjs:242,253 still says the runtime is refreshed "on the host, never in this container". It covers /maestro-update in installed projects and is not in the ticket's list, so it was left as is. It may still mislead a worker in this repo. Candidate ticket.
- merge-turn-gate.ts Docker turn text now says "the project's generation step" (generic across projects); it names `pnpm refresh:runtime` only as Maestro's own.
- Stale channel file: .claude/channels/task-437/test/reviewer--cold-review.1.md, written before the cold reviewer's verdict changed; superseded.
- The scribe left installing-maestro/sub-concepts/hook-arbitration.md:57-59 as is (container hooks run from the main checkout's read-only .claude/scripts, which a worker's refresh does not write). Please confirm.
- Merge turn: 463 also edits apps/maestro/.claude/skills/fast-test-suite/SKILL.md; keep both edits.
- The commit printed "Unable to create .../.git/packed-refs.lock: Read-only file system", but the commit and the task-437 ref are in place (task-437 = 6619a5ea742881cbd38d7e5e5d814c4d3838f6b1).

## Post-mortem
p002 (incomplete wording sweep: two extra cold rounds), p003 (cold reviewer SUCCESS with a confirmed defect in its doubts; stale payload).
