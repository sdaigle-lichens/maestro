# Direction brief: task 418, round 1

## Goal

The channel age-out (`sweep`) and `gap-reports --drop` must never act through a link that leads out of the channels folder. `--drop` must report each path by its full path.

## Deviations

- No criterion was dropped. The "never outside" criterion has a limit on macOS: a swap between the last check and the delete is not caught there. Row 45 names it.
- `guarded-files.txt` now lists `handoff-channels.ts`, which was missing. The ticket did not name this.

## Decisions

- One set of helpers in `no-follow-fs.ts` lists, deletes and moves files for `sweep`, the drop and 416's cleanup.
- Three hardenings also reach the helpers' other callers (worktree prepare, epic files): on macOS a root that is itself a link is refused, `mkdirNoFollow` rechecks before each folder it creates, and a named pipe cannot hang a read.
- A `.claude/channels` folder that is itself a link is no longer swept.
- A hard-linked scribe gap report is kept, not listed and not dropped.
- Ordinary message delivery between agents still acts by path, because the ticket keeps it unchanged. Row 45 names it.

## Touches

- `no-follow-fs.ts`, `handoff-channels.ts`, `finished-scopes.ts`, `maestro-task-status.cjs`
- Regenerated libs `maestro-session`, `maestro-epic`, `maestro-worker-runtime`, and their mirrors
- guard-design (row 45, SKILL.md, `guarded-files.txt`) and maestro-architecture `channels.md`
- New test file `channels-no-follow-418.test.ts`, 3 cases added to `finished-scopes-416-cli.test.ts`
- `plugin.json` 0.16.171 to 0.16.172

State: uncommitted on `task-418`. The backend agent reports 42 affected test files passing (1371 passed, 12 skipped). Linux-only cases did not run on this macOS host. Full verification left to the landing.

## Sibling impact

- Any sibling that changes `no-follow-fs.ts`, bumps `plugin.json` or regenerates the libs will overlap.
- `sweep` takes about twice as long on 100 folders: 26 to 49 ms with nothing aged, 66 to 124 ms with everything aged.

## Verified

Uncommitted changes on top of 7dd398b7:

- Run by the orchestrator: the two task test files and the parity test, 110 passed, 1 skipped.
- Reported by the backend agent: 42 affected test files, 1371 passed, 12 skipped; type check, lint and format check pass.
- Not run: the Linux-only cases, because this host is macOS.
- Full verification left to the landing.

## Fallback to human review

The epic's manager session `maestro-mgr-c569ec5f` is not in the list of live sessions, and sending it request m061 failed. The user decided this stop: approved in the worker session.

## Questions

1. Are the three hardenings that reach other callers acceptable in this ticket?
2. Is the doubled sweep time acceptable, given that the hook must not be delayed?
