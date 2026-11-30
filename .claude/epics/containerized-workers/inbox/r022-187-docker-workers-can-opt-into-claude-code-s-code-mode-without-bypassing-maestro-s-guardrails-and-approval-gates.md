# Report r022: 187-docker-workers-can-opt-into-claude-code-s-code-mode-without-bypassing-maestro-s-guardrails-and-approval-gates.md

- Task: 187-docker-workers-can-opt-into-claude-code-s-code-mode-without-bypassing-maestro-s-guardrails-and-approval-gates.md
- Written: 2026-11-30T21:03:14.858Z
- From session: containerized-workers-187

# Task 187 done: Code Mode opt-in for Docker workers

Commit e4d41ad on task-187 (rebased onto main, nothing pushed, not merged yet).
Verification: just verify green in the worktree (lint, check, typecheck; 232 test files, 4684 passed, 14 expected-fail on the accepted-limits list, 5 skipped; parity 44/44). Plugin 0.15.31.

## What shipped

- `worker_code_mode` (default off) in maestro.json, recorded per worker at launch; the /maestro page has the switch (Docker only). On: `-e CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`, consent keys pre-filled in the image (layout 8), model alias resolved or refused. Off: launch command unchanged.
- REPL tool calls are judged by the approval guard and the channel write guard (new core/repl-code.ts), and REPL is in the guard matchers project-wide.
- SCOPE GROWTH, approved by the manager as m016: a `git commit` / `git merge` landing gate in maestro-approval-guard.js, denied until `approval-check` reports APPROVED, plus the REPL evasion hardening.

## Findings

1. Verified from a real session: REPL-batched tool calls reach the PreToolUse hooks.
2. UNVERIFIED: Code Mode with the `claude setup-token` token.
3. Verified: the pre-filled consent keys skip the confirmation prompt.
4. Verified, except that `claude-fable-5-2` is inferred.

## Live trial: PENDING on task 199 (after 187 merges)

Three checks: the setup-token works, no confirmation prompt appears, the model id resolves.

## Accepted limits (user decision)

- The guards are heuristic permission-level checks. Docker is the real isolation.
- The landing gate does not cover: the ask-here route, tasks with no epic, cherry-pick / rebase / pull / am / revert / commit-tree, git aliases.
- 9 pre-existing Bash gaps: key globs, `m$'a'estro`, doubled slash, dot segment, tar/curl/bun record writes, approve after an option.
- 5 round-3 gaps: `echo git commit | sh`, `sh -c "$(printf ...)"`, two `node -e` HOME key reads, a REPL env name built by an array join.
- A process-starting REPL snippet that carries a data string mentioning git commit can be flagged.
- Reviewer warning, not fixed: the landing gate is skipped (fail-open) if lib/maestro-epic.cjs fails to load; the suggestion is to "ask" instead.

## Side effects and rollout

- Workers launched before this change need `maestro-update` or a relaunch to get the REPL matchers and the landing gate.
- The backend's probe wrote two codeMode consent keys and a trust entry into the user's real ~/.claude.json. Never touched by this session; the user may remove them.
