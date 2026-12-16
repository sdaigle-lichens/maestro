# Report r236: 289-a-command-excluded-from-the-sandbox-never-runs-a-file-or-project-command-a-sandboxed-session-could-write.md

- Task: 289-a-command-excluded-from-the-sandbox-never-runs-a-file-or-project-command-a-sandboxed-session-could-write.md
- Written: 2026-12-15T22:55:16.529Z
- From session: containerized-workers-289

289 done, committed on task-289 as f536eb05 (on base 151336ae). Full verification left to the landing.

What ran on this tree (uncommitted, identical content to f536eb05):
- parity.test.ts 44/44 and worktree-merge.test.ts 17/17 after the user's `pnpm refresh:runtime`
- @test round 9: 452 passed, 3 skipped (affected files)
- user's unsandboxed run of the pinning tests: 96/96
- reviewer: SUCCESS (sixth review and the two re-reviews)
Known failures not from 289 (worker-worktree-310 darwin pair, run-script sandbox-allow): check again after main (317) is merged in.

At the merge turn: merge main, rebuild libs and mirrors (user's `! pnpm --dir <worktree> refresh:runtime`), re-bump plugin.json above main's 0.16.91 (0.16.92), parity, then `tested`.

Behaviour changes:
- every Maestro sandbox exclusion names the installed-plugin copy; `/maestro-update` and uninstall migrate old entries
- the pinned `!` merge, verify, regenerate and teardown refuse `$` or globs in git words, `-c`, `GIT_*`, and git subcommands that are not built in; help, bundle and archive are refused
- only the Docker-worker merge stays excluded; the host merge and rebase-start are one `!` line
- the merge preview writes objects to a user-owned scratch folder (macOS per-user temp or cache, XDG_RUNTIME_DIR, /run/user/<uid>); with none, it shows a blocker and `merges=unknown`, and writes nothing to main
- the three gates fall back to the main checkout's maestro.json
- docs: the herdr opt-in is a full sandbox escape

AFTER probe (user runs, after landing, `/plugin` update and `/maestro-update`):
- B1: the original excluded-command bypass from the BEFORE notes; expect refused, or no project file run
- A7 and A10: the two bypasses from the BEFORE notes; expect refused
- an edited worktree maestro.json with no recorded value: the gates read the main checkout's maestro.json
- NODE_OPTIONS set in the environment of an excluded command: it is not passed to the pinned run
- probe-289 changes: exclusions now name the installed-plugin path, so the probe's command forms change too
The BEFORE result is in the task notes (a821d544).

Post-mortem items: p023, p024, p025, p026, p027. Add to p027: after a refresh the guard also refuses the worktree's `approval-check` (the only sandbox-exempt form), and the main-checkout copy runs sandboxed and reads no record. The user had to run the check by `!`.
