# Direction brief — task 263 (Prune button)

## Goal
/maestro page gets a Prune button beside Prune dry run: confirm dialog, real prune of this project's old worker images and stopped containers, then Docker build cache prune; the card shows removed, space freed and space left with labelled sources.

## Deviations
None from the ticket. Manager answer q006 applied: space left = host disk free space, plus docker system df totals labelled "as reported by Docker", unknown shown as "unknown", one-line note that the virtual disk may lag; no compaction.

## Decisions
- Launcher prune gains --build-cache (docker builder prune -f) and --json (ends with a MAESTRO_PRUNE_REPORT line the app parses), so the CLI and app do the same thing.
- PruneReport type lives in core/types.ts, re-exported through core/contracts.ts (the renderer isolation test forbids importing core/types).
- hostFree tries Docker Desktop's folder, then Docker's root dir, then the home folder (the last is a guess; label stays "host disk free space").
- Plugin patch bump 0.16.36 -> 0.16.37 (260/256 overlap: second to merge takes the next patch).

## Touches
core: worker-prune, types, contracts, index, worker-launcher, plugin-entries/maestro-worker-runtime; main/ipc; shared/ipc; preload; renderer routes/maestro.tsx and new components/worker-prune-card.tsx; plugin scripts/maestro-worker-runtime.cjs and its generated lib; plugin.json; maestro-architecture skill note; new test worker-prune-real-263.test.ts.

## Sibling impact
Shares plugin.json and the generated lib with 260; worker-runtime with 256. Needs a host pnpm refresh:runtime before parity passes.

## Questions
None.

## Verified
Base commit ec009c1187eefb9a3f6e14c03e17939005e27e3c plus the uncommitted 263 changes in /Users/samueldaigle/Documents/gits/maestro-task-263. Host refresh:runtime was run (q007). just verify exit 0: 319 test files, 6158 tests passed (14 expected fail, 6 skipped), lint/check/typecheck clean. parity.test.ts 44 of 44 passed. Docker is not in the container, so a real prune was never run against a daemon; covered by fake-runner unit tests.

## Proposed commit
Files: all 263 changes incl. .claude/scripts mirrors, .claude/maestro.json (runtimeVersion 0.16.37), scribe-output/maestro-architecture.ast.json, the new component and two new test files.
Message:
feat(maestro): real Prune button on the /maestro page with build cache clear (263)

Adds a confirmed Prune beside the dry run: removes this project's old worker images and stopped worker containers, then clears Docker's build cache (launcher prune --build-cache --json). The card shows what was removed, space freed and space left, each labelled with its source, unknown shown as unknown. Plugin 0.16.37, libs and mirrors refreshed.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

## Merge plan
Merge task-263 (tip e3fba7d7f85d21061a960bb77f9b4f9c48c91612) into main with --no-ff on the host via the printed maestro-task-status.cjs merge command. The commit was verified green (just verify exit 0, parity 44/44). Plugin version 0.16.37: if 260 or 256 merge first, the merge needs the next patch. Merge then runs pnpm verify on the result.
