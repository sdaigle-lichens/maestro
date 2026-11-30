# Report r023: 187-docker-workers-can-opt-into-claude-code-s-code-mode-without-bypassing-maestro-s-guardrails-and-approval-gates.md

- Task: 187-docker-workers-can-opt-into-claude-code-s-code-mode-without-bypassing-maestro-s-guardrails-and-approval-gates.md
- Written: 2026-11-30T21:08:29.644Z
- From session: containerized-workers-187

# Task 187 follow-up proposals (addendum to r022)

Task 187 is merged as 5c04495 (work commit e4d41ad) and `pnpm verify` passed on the merged result. These are proposals only. I created no tasks; the manager decides what to queue.

1. **Fail-open landing gate.** `maestro-approval-guard.js` skips the commit/merge gate if `lib/maestro-epic.cjs` fails to load. Make it return "ask" instead. Small, and it closes the reviewer's warning. Touches `plugins/maestro/scripts/maestro-approval-guard.js` and its test, plus a plugin patch bump.
2. **Ungated git paths.** The gate does not cover cherry-pick, rebase, pull, am, revert, commit-tree, git aliases, the `ask-here` route or tasks with no epic. Decide which of these are worth gating. Only worth doing if the gate has to be closed rather than heuristic.
3. **Backend probes must not write real-home state.** The backend's probe wrote two codeMode consent keys and a trust entry into the user's real `~/.claude.json`. Probes should run against a throwaway HOME. This could be a rule or a note in the backend agent.
4. **Round-3 and pre-existing bypasses (optional).** 14 cases are recorded as expected-fail: `echo git commit | sh`, `sh -c "$(printf ...)"`, two `node -e` HOME key reads, a REPL env name built by an array join, and the 9 Bash gaps (key globs, `m$'a'estro`, doubled slash, dot segment, tar/curl/bun record writes, approve after an option). The user accepted these as limits. Close them only if the guard is meant to be more than a heuristic; Docker is the real isolation.
5. **Task 199 live trial.** Still pending. It must check: the setup-token works with Code Mode, no confirmation prompt appears, the model id resolves (`claude-fable-5-2` is inferred). Workers launched before 187 need `maestro-update` or a relaunch.

Not covered here: a post-mortem of this session. It was rough, with several test-fail rounds, and I have not run `/maestro-post-mortem`.
