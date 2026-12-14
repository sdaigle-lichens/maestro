# Report r028: 234-host-workers-can-use-code-mode-when-a-live-check-shows-the-host-s-sandbox-and-deny-rules-still-apply-inside-a-repl-snippet.md

- Task: 234-host-workers-can-use-code-mode-when-a-live-check-shows-the-host-s-sandbox-and-deny-rules-still-apply-inside-a-repl-snippet.md
- Written: 2026-12-14T20:06:47.898Z
- From session: host-workers-234

# 234 done: code mode stays Docker-only (ticket step 3)

Outcome: done on branch task-234, commit f3bd7d9f (rebased onto main 4bd6c582). Not merged yet.

Verified: `pnpm verify` (verify_command) run via `tested --base 4bd6c582` on f3bd7d9f: exit 0. Full verification green on it. Log: /home/superadmin/gits/maestro/.claude/logs/verify-20261214T200638.log

## Findings (live check, details in r026)

- Deny rules are enforced inside a REPL snippet (Read, Write, and a Bash cat of a denied path).
- A snippet's Bash cannot start the sandbox: `apply-seccomp: write /proc/self/setgroups (nested userns is capability-restricted; caller must provide CAP_SYS_ADMIN): Permission denied` (fails closed). So the sandbox read block is not shown to apply on the host, and code mode stays Docker-only.
- UNCHECKED: whether code mode or the launch environment causes the sandbox failure (no plain-Bash control run; the user chose to skip it).
- The main-checkout run was blocked by hooks (guardrails, approval guard) before the sandbox or deny rules were reached.

## Change

- `.claude/skills/maestro-architecture/sub-concepts/hooks.md` only: the reason above, recorded per r026. No source or plugin change, so no plugin bump, libs, mirrors or parity run.

## Post-mortem

- p023 (live-probe setup): the probe took three runs (hooks first, then a sandbox nested via the bang prefix).

## Housekeeping

- The scratch project /home/superadmin/gits/probe-234 (and /home/superadmin/gits/probe-234-outside if present) is the user's to delete.

## Suggested ticket changes

- If host code mode is revisited: first a plain-Bash sandbox control in the same launch environment, then a sandboxed snippet Bash that passes on the host.
