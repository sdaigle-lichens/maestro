# Task 280, direction brief (round 1)

## Goal

After a Docker worker's merge is verified and its post-mortem is recorded, the manager closes that
worker's herdr pane itself, then runs `finish-worker` and `prune`, without asking the user. Host
workers are unchanged: the user is asked, the manager never closes them.

## Deviations

None from the ticket. Safeguards added beyond it: `close-worker` also refuses when the task is not
recorded as merged, when the pane is the manager's own or is recorded for another unfinished worker,
when the manager is not running inside herdr, when it runs in a worker container, and when the host's
launch record says `host`.

## Decisions

- A new command, `maestro-epic.cjs close-worker <slug> "<worker name>"`, rather than skill text alone:
  the code enforces which pane may be closed (recorded pane, by id, Docker runtime from the worker's
  record). It records nothing; `finish-worker` and `prune` follow as separate steps.
- herdr command: `herdr pane close <pane_id>`, herdr 0.9.5, checked on the host with a throwaway tab
  (closing the only pane closes the tab). See `notes/280-herdr-close.md`.
- herdr answers with an error, or no pane is recorded: say why and ask the user. `pane_not_found` is not
  taken as proof that the session stopped, because a moved pane gets a new id.
- herdr cannot be reached (sandbox, missing binary, timeout): print one `!` command joining the close,
  `finish-worker` and the prune.
- The code does not check that the post-mortem was recorded. The skill makes the manager wait for the
  acknowledged done report, since a worker records its items before reporting and a clean session
  records none.

## Touches

- `apps/maestro/src/core/worker-delivery.ts`, `apps/maestro/src/core/plugin-entries/maestro-epic.ts`,
  `apps/maestro/src/core/epics.ts` (comments only)
- `plugins/maestro/scripts/maestro-epic.cjs`, `plugins/maestro/scripts/lib/maestro-epic.cjs` (generated)
- `plugins/maestro/skills/maestro-manager/SKILL.md` (cleanup section, spawning intro, loop step 6)
- `plugins/maestro/skills/maestro-install/references/herdr.md`
- `plugins/maestro/.claude-plugin/plugin.json` (0.16.61 to 0.16.62)

## Sibling impact

- Every other open plugin ticket also bumps `plugin.json` and may rebuild `lib/maestro-epic.cjs`: expect
  a version or generated-file conflict for whichever lands second.
- This worktree needs `pnpm refresh:runtime` from the user before the commit. Two mirror parity tests are
  red until then, for that reason only.

## Questions

- What a running worker container does when its pane closes has not been checked live, and
  `finish-worker` runs right after the close without confirming that the container stopped. Is it
  acceptable to watch this on the first real use, or should this ticket confirm the stop first?

## Manager verdict

m008: on-track (round 1). Container behaviour on pane close is watched on the first real use, not in this ticket.

## Proposed commit (commit stop, on task-280 at 58bc5d0a)

Message:

    feat(maestro): the manager closes a merged Docker worker's herdr pane itself (280)

    New maestro-epic.cjs close-worker closes only the pane recorded for a merged Docker
    worker (w<n>:p<n>, by id); refusals fall back to asking the user, an unreachable herdr
    prints one ! command (close, finish-worker, prune). Host workers unchanged. Plugin 0.16.62.

    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

Files: apps/maestro/src/core/{worker-delivery,epics}.ts, plugin-entries/maestro-epic.ts, two new tests
(test/core/worker-close-280.test.ts, close-worker-cli-280.test.ts), plugins/maestro/scripts/maestro-epic.cjs,
scripts/lib/maestro-epic.cjs (generated), skills/maestro-manager/SKILL.md, maestro-install/references/herdr.md,
plugin.json, the .claude/scripts mirrors and .claude/maestro.json runtimeVersion (from refresh:runtime),
three concept skills and their scribe-output graphs.

## Verified

Uncommitted tree on 58bc5d0a, after refresh:runtime: parity, worker-close-280, close-worker-cli-280,
worker-delivery-221, worker-cleanup-180 and isolation tests: 200 passed, 5 skipped, 0 failed; type
check passed. Full verification left to the landing (step 6, `tested`).

## Proposed commit 2 (version bump after the rebase)

Rebased onto main 669dec1c (task 239 took 0.16.63). Feature commit is now 228c622f.
Conflicts resolved as the user chose: workers-and-landing skill version 3.1; task-queue and
workers-and-landing ast.json rebuilt with code-graph extract + apply on the rebased code.

Message: `chore(maestro): bump plugin to 0.16.64 for 280 after the rebase`
Files: plugins/maestro/.claude-plugin/plugin.json, .claude/maestro.json (runtimeVersion only).
Verified on it: parity test + 280's two test files, 3 files, 92 passed, 0 failed.
Full verification left to the landing.

## Merge plan

Merge task-280 (05056932) into main with --no-ff. Main is 2 commits ahead (f0dffc23, b6347e2c, epic bookkeeping only); merges=clean.
Full verification: `tested --base 669dec1c` green on 05056932 (recorded).
Steps (merge-plan):
1. set-aside: the main checkout's uncommitted `.claude/maestro.json` change (it removes the `tdd` workflow; not this task's) goes into stash maestro-merge-task-280.
2. merge: maestro-task-status.cjs merge (sandbox-blocked here, so it is handed to the user as one `!` line).
3. restore-stash: puts that `.claude/maestro.json` change back.
Bookkeeping files (epic inboxes, state.json, review files) are committed by the merge itself.
