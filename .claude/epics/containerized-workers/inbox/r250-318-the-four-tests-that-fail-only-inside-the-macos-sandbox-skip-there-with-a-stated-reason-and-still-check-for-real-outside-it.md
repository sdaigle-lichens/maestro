# Report r250: 318-the-four-tests-that-fail-only-inside-the-macos-sandbox-skip-there-with-a-stated-reason-and-still-check-for-real-outside-it.md

- Task: 318-the-four-tests-that-fail-only-inside-the-macos-sandbox-skip-there-with-a-stated-reason-and-still-check-for-real-outside-it.md
- Written: 2026-12-17T00:22:33.000Z
- From session: maestro-2fcd45cd

# Task 318 — done

Outcome: done, committed on task-318 at 82ce16d7894ba25fd33fc8c8d84b1f29ae6e181e (base a3a78fb2), not yet merged.

## Verified

- Commit 82ce16d7: `pnpm verify` (tested --base a3a78fb2) exited 0 — full verification green on it (inside the sandbox; the four tests skip there with their reasons).
- Host check by the user, outside the sandbox, on the same changes: run-script.test.ts + epic-doorbell-246-qa.test.ts: 2 files passed, 36 passed / 1 skipped (the pre-existing Linux-only test). All four target tests ran and passed. That matches the pre-change outside-sandbox figure (36/1).
- landing-212: 38 passed / 1 pre-existing skip with GIT_CONFIG_GLOBAL pointing at an empty useConfigOnly config, and normally.

## Root causes

- run-script (maestro-sandbox-allow.cjs case): inside the macOS sandbox, a child started as bare `node` reports process.execPath as `node`. The script's ENOENT message names execPath, so the real side prints `node` and the in-process side prints the full path. The runner is not diverging; the cause is the sandbox. The skip applies only when a probe child reports a non-absolute execPath AND the script is in PRINTS_EXEC_PATH.
- epic-doorbell (3 flag tests): the sandbox refuses `ps` and macOS has no /proc, so the parent command line is unreadable and the flag reads UNKNOWN. The tests skip only when the test process's own command line is unreadable by the same method.
- landing-212 (3, amendment): not a product defect. The merge path's bookkeeping commit needs an identity from config or env, and the fixture repos lacked one of their own. They now get a repo-local user.name and user.email. No product code changed.

## Findings / open

- AC "a deliberate change to a script's error text still fails the comparison outside the sandbox": not demonstrated by a separate run. Outside the sandbox the skip condition is false, so the unchanged full comparison runs (the host run above). Both sides execute the same script, so an error-text change shows only where it differs between the in-process and real runs.
- Nothing under plugins/ changed; no version bump.

## Post-mortem

- p038: the `! … worktree` command printed by `excluded worktree` fails when the user runs it ("no resolvable session id"), because the user's shell has no CLAUDE_CODE_SESSION_ID. Workaround: prefix it with the env var. Suggest a ticket.
- The sandbox also blocked `git commit` in the worktree (index.lock: Operation not permitted). The user committed through a script.

## Suggested ticket changes

- A follow-up ticket for p038.
