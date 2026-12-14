# Report r013: 311-when-the-project-opts-in-with-guardrails-pnpm-store-the-missing-dependencies-notice-tells-the-agent-to-install-a-worktree-s-pnpm-dependencies-itself-inside-the-sandbox.md

- Task: 311-when-the-project-opts-in-with-guardrails-pnpm-store-the-missing-dependencies-notice-tells-the-agent-to-install-a-worktree-s-pnpm-dependencies-itself-inside-the-sandbox.md
- Written: 2026-12-14T13:23:11.680Z
- From session: host-workers-311

# 311 — done report

**Outcome:** done on `task-311`, ready to merge. Commit `54492925` (feature `18bbcc92` + bump `54492925`), rebased onto main `51694589`.

**Verified:** `pnpm verify` (verify_command) via `maestro-task-status.cjs tested --base 51694589` on 54492925: exit 0, recorded GREEN. Full verification green on it. Log: `.claude/logs/verify-20261214T131735.log`.

## What landed
- worktree-deps: opt-in branch (GUARDRAILS_PNPM_STORE non-empty, pnpm the only lockfile, linked worktree, not docker) prints the exact sandboxed command with every flag, re-run on exit 0, non-zero exit = not installed with no retry and the `! pnpm --dir "<wt>" install` fallback. Every other case keeps today's text byte for byte.
- `worker-worktree` notice states the manager's write-scope precondition (sibling `<repo>-task-NNN`), matching manager skill step 4.0.
- INSTALL_FOLLOWS early return kept; no Maestro script installs; nothing added to excludedCommands or permissions.allow.
- Orchestrator template paragraph ("never install in any way the notice does not name", symlink ban kept); developer docs task-claims.md and session-state.md updated.
- Plugin 0.16.73 (main was already at 0.16.72 from 309), libs rebuilt, mirrors refreshed, parity green.

## Partial-install investigation
Path: real fixture linked worktrees under /tmp/claude-1000 with a throwaway HOME and store, pnpm 12.10.1, Linux. A fetch failure or a mid-fetch kill leaves only `.pnpm` (reads as missing); a failed root postinstall leaves `.modules.yaml` and top-level links (reads as installed). No reliable completion marker: fallback taken, no marker change, the "non-zero exit means not installed" wording is in the notice and both skills. Recorded in the source comment; tests pin both layouts.

## Deviations
- The new branch also requires a linked worktree (`.git` is a file), to match the guard. Manager verdict m003 on-track.

## Findings / follow-ups
- A node_modules holding only a dangling top-level symlink counts as installed (pre-existing hasInstalledModules behaviour; reviewer: follow-up, not 311 scope).
- Test helper pinnedEnv now scrubs GUARDRAILS_PNPM_STORE (the session env leaked it into every CLI test).

## For the user
- Host check needed: that a sandboxed manager can run the sandboxed command on a prepared sibling `<repo>-task-NNN` worktree (not verified here).
- Consumer projects need `/maestro-update` to get the new scripts and orchestrator text.
- Not verified: the real home store, macOS.
- `pnpm refresh:runtime` and the parity test were run (by the user, after the rebase too); parity green.

## Post-mortem items
p007 (missing payloads in a worktree run), p008 (mark-task-done in the plan blocks `done`), p009 (unknown skill fast-test-suite surfaced to test).

## Suggested ticket changes
- Follow-up ticket for the dangling-symlink installed check, if wanted.
- 310 rebases on this (step 4.0, worker-worktree path, libs, plugin.json).
