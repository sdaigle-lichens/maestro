# A host epic worker can commit on its task branch under the Linux sandbox

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A host epic worker prepared with the worker-worktree command (task 204's commit grant written into the worktree's own gitignored settings.local.json) and launched from its worktree must be able to commit on its task branch from inside Claude Code's sandbox on Linux (bubblewrap), with no hand commit by the user. Today it can't: reported from code-graph's epic concept-skills-auto-update (tasks 091 and 092, Linux, bubblewrap, relayed as note n019), both workers' commits failed because the sandbox blocked the update of refs/heads/task-NNN, and the user committed by hand both times.

Verified: the grant is built in the plugin's maestro-task-status.cjs (the worker-worktree prepare path). It allows writing the worktree's git directory, the shared objects folder, the branch ref file refs/heads/task-NNN, refs/heads/task-NNN.lock and the branch reflog, denies the worktree's config.worktree, gitdir and commondir, and deliberately does not grant packed-refs (it holds every branch).

Assumed, unverified (confirm first, on Linux with the sandbox on, before designing the fix): bubblewrap can only bind paths that exist when the sandbox starts, so the not-yet-existing task-NNN.lock grant has no effect, and git creates that lock inside refs/heads/ (not writable) and renames it over the ref, so file-level grants cannot work. The same may hold for the reflog of a branch with no reflog file yet, and for the ref file itself on a branch that is packed or new. Also check how macOS (Seatbelt) behaves, so the fix keeps working there.

The fix must keep the grant's intent: a worker can move only its own task branch, never main or another task's branch, and never packed-refs or the worktree's config, gitdir or commondir. Granting all of refs/heads/ would let a worker move main; if that turns out to be the only working option on Linux, stop and ask the manager and the user before taking it, and name what else protects main (for example the existing guard hooks). Candidate directions to weigh (not prescribed): creating the lock and reflog paths before the sandbox starts so they can be bound, a ref layout or git setting that keeps the branch's writes inside a path the grant can cover, or a narrow excluded helper command that performs only the ref update for that branch.

Also: tests for the grant (the paths written, including any pre-created ones) and, where the sandbox is available, a check that a commit on the task branch succeeds and an update of main is refused; a plugin version bump (patch); any regenerated libs and their .claude/scripts mirrors; and the docs that describe the grant (maestro-manager skill, the task-queue and maestro-architecture skills). A worker without the sandbox may not be able to run the live Linux check: the done report then gives the user exact host steps.

## Acceptance criteria

- [ ] The root cause is confirmed on Linux with the sandbox on (or the hypothesis is refuted and the real cause named) before the fix is chosen
- [ ] A host worker prepared with worker-worktree and launched from its worktree commits on its task branch under the Linux bubblewrap sandbox without a hand commit, including the first commit on a new branch
- [ ] The worker still cannot move main or another branch, write packed-refs, or write the worktree's config.worktree, gitdir or commondir
- [ ] macOS behaviour is unchanged or explicitly checked
- [ ] Re-running the prepare command stays idempotent and keeps existing local settings
- [ ] Tests cover the grant's written paths and, where the sandbox is available, a successful task-branch commit and a refused main update; the full suite is green
- [ ] The plugin version is bumped (patch), any libs are regenerated, parity passes, and the docs describing the grant are updated
- [ ] The done report gives exact host steps to verify the commit live on Linux if the worker could not

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs (worker-worktree prepare, commit grant)
- any plugin-entries source and generated plugins/maestro/scripts/lib/*.cjs if the grant moves there, plus .claude/scripts mirrors
- plugins/maestro/.claude-plugin/plugin.json (version)
- plugins/maestro/skills/maestro-manager/SKILL.md, .claude/skills/task-queue, .claude/skills/maestro-architecture
- tests under apps/maestro/test
- version and mirrors overlap 216, 217, 213 and multi-epic-coordination 212: merges after 216; whoever merges second rebases and rebuilds

## Manager direction

- Added after the manager's ticket review (2026-12-04, user-agreed): this project's host is macOS and a Docker worker runs with the Claude Code sandbox off (bubblewrap inside the container would need privileges), so no worker here can confirm the root cause. Start this task only on a Linux host with the sandbox on (for example the machine where code-graph hit it), or after the user has run the cause check there and recorded the result in this file.
- Of the candidate directions, prefer the narrow helper command if the file-level grant cannot work: it matches the existing pattern of sandbox-excluded `node .claude/scripts/...` commands (as `approval-check` is), and it can refuse any ref but the worker's own `task-NNN`.

## Blocked by

- `216-a-docker-worker-runs-the-project-s-full-verification-inside-its-container.md`
