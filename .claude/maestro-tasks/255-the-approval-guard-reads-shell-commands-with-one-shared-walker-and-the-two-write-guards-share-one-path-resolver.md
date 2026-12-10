# The approval guard reads shell commands with one shared walker, and the two write guards share one path resolver

> **Closed (ticket review, 2026-12-10): folded into task 213** as its items 10 and 11. Both tasks
> deduplicate runtime helpers over the same libs and version bump, and they disagreed on the
> quoting helpers and the resolver; 213 now owns both with one rule. The blocker on 234 was dropped:
> 234 waits on a live check by the user and may change no guard code.

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Refactor found by the install-update-hygiene end-of-epic refactor scan and agreed with the user. (1) The approval guard picks shell commands apart twice: once for its general judgement of a command and once for finding landing stops (git commit / git merge), each with its own recursion through `sh -c`, `eval`, heredocs, pipes and command substitution. In a security guard the two copies can drift: teach one to see through a new wrapper and not the other, and a commit hidden that way stops counting as a landing stop. Replace both with one shared walker that yields the simple commands to judge. (2) The channel write guard and the worktree write guard each have a private resolver for the real path of the deepest existing ancestor plus the missing tail (null on a dangling symlink); move it to one shared module both import. Deliberately not changed: the approval guard's own path resolver (it expands ~ and never returns null) and the two shell-quoting helpers (one leaves safe strings bare, the other always quotes), because they are not the same functions. No guard verdict may change. Including tests that show both the general check and the landing check catch a git commit hidden in sh -c, eval, a heredoc, a pipe and a command substitution, regenerated libs and refreshed mirrors (pnpm refresh:runtime), the plugin patch version bump, and the maestro-architecture hooks sub-concept if it names the walkers.

## Acceptance criteria

- [ ] One shared walker feeds both the approval guard's general command check and its landing-stop check; a test shows a git commit hidden in sh -c, eval, a heredoc, a pipe and a command substitution is caught by both
- [ ] The channel and worktree write guards import one shared resolver that still returns null for a dangling symlink
- [ ] The approval guard's own path resolver and both shell-quoting helpers are unchanged
- [ ] Every existing guard test passes unchanged; the full suite is green; plugin version bumped (patch), libs regenerated, parity passes

## Touched surfaces

- apps/maestro/src/core/approval-guard.ts, channel-write-guard.ts, worktree-write-guard.ts, a new shared helper module in apps/maestro/src/core (owned by this task)
- generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors; plugins/maestro/.claude-plugin/plugin.json (version)
- .claude/skills/maestro-architecture (hooks sub-concept) if it names the walkers
- tests under apps/maestro/test
- blocked by 234 and 241 (containerized-workers), which edit approval-guard.ts: this task starts from their merged code. Parallel OK with the rest on the plugin version and generated libs: whoever merges second rebases, runs pnpm refresh:runtime and takes the next patch version

## Blocked by

- `234-host-workers-can-use-code-mode-when-a-live-check-shows-the-host-s-sandbox-and-deny-rules-still-apply-inside-a-repl-snippet.md`
- `241-when-the-approval-guard-refuses-a-session-that-is-not-the-epic-s-recorded-manager-the-refusal-names-both-names-and-tells-it-to-ask-the-user-before-running-set-manager.md`
