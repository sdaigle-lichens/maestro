# Workers' approval stops can be answered by the user in the manager session, with approvals_in_manager

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today a host worker's human-review, commit and merge stops always prompt the user in the worker's own herdr tab, so with several epics running the user has to visit every worker. With manager approval on, a containerized worker accepts a manager approval record, but an escalated stop is answered by the user in the manager (a hook records the answer) and the worker still asked again in its own pane in the containerized-workers trial (task 183): a double approval.

Add an opt-in project setting `approvals_in_manager` (default off; recorded per worker at launch like `manager_approval`, so a change affects only later workers; editable on the desktop app's `/maestro` page). When it is on and the worker's epic has a live manager:

1. At each human-review, commit and merge stop, the worker writes an approval request to the epic inbox (and, for a host worker, sends the manager one line) instead of asking in its own session, then waits.
2. The manager asks the user with its existing escalation question (the `approval-escalation:` marker, Approve/Reject); the existing hook records the user's own answer. The manager never answers for the user, and a manager approval record (manager_approval) is a separate thing that keeps its own rules.
3. The worker's gate accepts only a recorded user answer matching its exact task, stop and commit, and continues without asking again. A rejection stops it with the user's reason.
4. When no manager is live or reachable, or the setting is off, the worker asks the user in its own session exactly as today.
5. Forgery: a host worker runs as the same user, so the approvals directory must be protected from the worker by Claude Code's own controls: a deny rule and the guardrail hook block a worker session from writing approval records, and the gate rejects any record not written by the recording hook path. State in the skill and the app's setting description that on the host this is permission-level protection, not isolation as in Docker.

Also fix the double approval for containerized workers: a worker checks for a matching recorded answer before prompting. Includes core logic in the approval gate and the epic commands, the hook, the config schema and types and the `/maestro` page, the orchestrator template, the manager skill, tests including messages in source code, generated libs and `.claude/scripts` mirrors (the user runs `pnpm refresh:runtime`), and a plugin **minor** bump (workers gain a new approval route).

## Acceptance criteria

- [ ] With approvals_in_manager on and a live manager, a host worker's human-review, commit and merge stops are asked in the manager session and the worker proceeds on the user's recorded answer without prompting in its own tab; a test covers each stop
- [ ] A rejection stops the worker with the user's reason
- [ ] With no live manager, or the setting off, the worker prompts in its own session as today
- [ ] A worker session cannot write an approval record (deny rule and guardrail), and the gate rejects a record not written by the recording hook; tests cover both
- [ ] A containerized worker no longer asks again after the user answered in the manager
- [ ] The setting is recorded per worker at launch and editable on the /maestro page with its host-protection caveat
- [ ] plugin.json minor-bumped, generated libs rebuilt, mirrors refreshed, full suite green

## Touched surfaces

- apps/maestro/src/core/human-review-gate.ts, manager-approval.ts, epics.ts, plugin-entries/maestro-epic.ts
- plugins/maestro/scripts/maestro-human-review-gate.js, maestro-epic.cjs, the approval-escalation recording hook, guardrail deny rules shipped by install
- apps/maestro/src/core/config.ts, types.ts, routes/maestro.tsx
- plugins/maestro/templates/maestro/SKILL.md, plugins/maestro/skills/maestro-manager/SKILL.md
- generated libs, .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version, shared): parallel OK with the first task of this epic; cross-epic merge order containerized-workers 190 then this task, it rebases; whoever merges second rebases and re-bumps

## Manager direction

- **Project-root lookup (note n004 from containerized-workers).** 190 merged (`c80f372`). `apps/maestro/src/core/gate-project.ts` is now the single lookup for the project root from any folder of a checkout or worktree. The human-review gate, the channel guard, step0, session-name and hook-arbitration all use it. Build `approvals_in_manager` on it; don't add a second lookup beside it.
- **Merge order with 192.** 192 is running and will probably merge first. Whichever of 192 and 194 merges second rebases and re-bumps `plugin.json` (the version on main is 0.15.23 or later). Until 192 lands, a merge on main needs `scribe-output/.update-skills.head` set aside (stash push, merge, stash pop).

- **Redirect from m002 (round 1): a host worker falls back by itself.** Acceptance criterion 3 says that with no live manager the worker asks in its own session. A host worker can see whether its manager is live, so it must fall back on its own when the manager is not live. That must not depend on someone passing `--unreachable`, and a test must cover it. How it checks is the implementation's call.
- **Docker worker with a dead manager (decided by the user).** This limit is accepted. A containerized worker cannot detect a dead manager, so it may wait at the stop. The manager skill and the `/maestro` setting description must say so, and name `approval-request --unreachable` as the way to unblock it in the worker's own pane. No timeout.
- **Accepted from the brief:** the manager writes the pending escalation itself (`approval-escalate --reason user-approval`), as the manager skill already does for escalations, and the guard may be stricter than the design.
- **Merge order with containerized-workers 187, 188 and 191.** They touch the same worker-runtime, `maestro-epic` and approval-check code, and 191 also changes how approvals follow commits after a rebase. 194 merges before them (order: 192, then 194, then 188, 191, 187), and they rebase onto it.

## Blocked by

- `190-the-human-review-gate-stops-the-step-even-when-the-session-runs-from-a-subfolder-of-the-checkout.md`
