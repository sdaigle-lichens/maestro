## Goal

Opt-in `approvals_in_manager` (default off, recorded per worker at launch): human-review, commit and merge stops are asked in the manager session, only a signed record of the user's own answer settles them, and a containerized worker is not asked twice. Implementation round (backend and frontend) is done, uncommitted, in worktree `task-194`. Tests, review and docs are still to come.

## Deviations

- `approval-request` does not write the pending escalation (Docker mounts approvals read-only; deny rules and sandbox block the write). The manager writes it with `approval-escalate --reason user-approval`.
- No manager liveness check. The fallbacks to asking in the worker's own session are `approval-request --unreachable` or no recorded manager. A Docker worker cannot detect a dead manager.
- The guard is stricter than the design: the signing key is blocked for all sessions, and `approval-escalate` is blocked for non-managers as well as `approve`.

## Decisions

- User answers are signed with Ed25519: private key under `~/.config/maestro/keys/`, public key beside the records.
- A new small guard hook blocks record writes and key access; install adds deny rules.
- A marked question that arrives with answers already filled in is refused, so the manager cannot answer for the user.
- Approvals are keyed by commit: uncommitted content is not identified, and an approval at HEAD also settles a later review round at the same HEAD. A rejected stop reopens at the same commit only through reason `user-approval`.
- Host protection is permission-level only. The guard misses relative paths in Bash, command aliases, a `MAESTRO_APPROVALS_DIR` override, obfuscated commands, and a session renamed to the manager's name. The skill text and the app say it is not isolation.
- Cause of the double approval (task 183): the container worker ran land-the-task and asked commit and merge in its own pane without running `approval-check`. Gate, template and land-the-task now cover it.
- `plugin.json` 0.15.23 to 0.16.0.

## Touches

- Core: `manager-approval.ts`, new `approval-guard.ts`, `epics.ts`, `human-review-gate.ts`, `install.ts`, `uninstall.ts`, `config.ts`, `types.ts`, `hook-arbitration.ts`, plugin entries, IPC.
- App: `routes/maestro.tsx` (new switch with the host caveat).
- Plugin: new `maestro-approval-guard.js`, `hooks.json`, review-gate, epic, install, uninstall, sandbox-allow and worker-runtime scripts, generated libs, orchestrator template, `maestro-manager` and `land-the-task` skills, install sandbox reference, `plugin.json`.
- Not yet verified: no real Claude session, container, or deny-rule/sandbox enforcement was exercised. Mirrors are not yet refreshed.

## Sibling impact

- Task 192: whichever of 192 and 194 merges second rebases and re-bumps `plugin.json`.
- User steps: `pnpm refresh:runtime`, and re-running the sandbox-allow script with `--apply` for three new exclusions (`approve`, `approval-escalate`, `approval-check`).

## Questions

- Is skipping a manager liveness check acceptable against criterion "with no live manager, the worker prompts in its own session", given the `--unreachable` fallback?
- Is the manager writing the pending escalation (rather than the worker's request) acceptable?
