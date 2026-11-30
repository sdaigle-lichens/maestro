# A task resumed from another machine starts from its pushed branch, and a late manager verdict visibly replaces the fallback human review

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Two small fixes found in task 194's post-mortem (report r003 in the multi-epic-coordination epic inbox).

1. Resuming a task pushed from another machine. When a /maestro session sets up a task's worktree (the `worktree` command of maestro-task-status.cjs, which the orchestrator runs before dispatching), and the task's branch `task-NNN` does not exist locally but `origin/task-NNN` does (work committed and pushed from another machine), the worktree must start from `origin/task-NNN` on a local `task-NNN` branch created at that commit, not from the default branch. Today it starts from the default branch, and the user hand-runs several git steps to move it onto the pushed work. The command must say which base it used. It must not fetch on its own if that leaves the sandbox: when the remote-tracking ref is stale or missing, it prints the exact `! git fetch origin task-NNN` for the user and how to re-run. A local `task-NNN` that already exists keeps today's behaviour. Where a git step cannot run inside the sandbox (the worktree's git metadata), it prints the exact `!` command, as the landing commands already do. Assumed, unverified: the command currently ignores remote branches; confirm before designing around it.

2. Late manager verdict over a fallback human review. When a worker's manager-review stop falls back to a human review (no live manager) and a manager verdict is then recorded for that same stop before the user answers, the success path continues on the verdict, which is the intended behaviour under approvals-in-manager (194). But the brief file keeps its `## Fallback to human review` section, so it reads as if the user's review was skipped. Make the fallback text (in the brief template, the human-review gate's messages, the orchestrator template and the manager skill, including messages in source code) say that a manager verdict recorded after the fallback started replaces the pending human review. The worker should note in the brief which one decided the stop (the manager's verdict id, or the user's answer). No behaviour change to who may decide.

Includes tests for both, the generated libs rebuilt from their TypeScript sources, the runtime mirrors refreshed, and the plugin version bump (patch).

## Acceptance criteria

- [ ] With no local task-NNN and an up-to-date origin/task-NNN, the worktree command creates the worktree on that pushed work and prints that it used origin/task-NNN as the base
- [ ] With no local task-NNN and no remote-tracking ref for it, the command keeps today's base and prints the exact `! git fetch origin task-NNN` to run first, never fetching on its own from inside the sandbox
- [ ] An existing local task-NNN keeps today's behaviour
- [ ] A git step the sandbox blocks is handed to the user as an exact `!` command, never retried
- [ ] The fallback-to-human-review text says that a manager verdict recorded later replaces the pending human review, in the gate messages, the orchestrator template and the manager skill
- [ ] After a late verdict, the brief records which decided the stop (the verdict id or the user's answer)
- [ ] Tests cover the pushed-branch, missing-ref and existing-branch cases and the late-verdict note; the full suite and the parity test pass; plugin.json gets a patch bump

## Touched surfaces

- apps/maestro/src/core/ worktree creation used by maestro-task-status.cjs worktree (claims/landing area)
- apps/maestro/src/core/human-review-gate.ts (fallback messages)
- plugins/maestro/scripts/maestro-task-status.cjs and plugins/maestro/scripts/lib/*.cjs (generated)
- plugins/maestro/templates/maestro/SKILL.md (orchestrator template)
- plugins/maestro/skills/maestro-manager/SKILL.md
- .claude/scripts/ mirrors and the rendered orchestrator (pnpm refresh:runtime)
- plugins/maestro/.claude-plugin/plugin.json (version, shared)
- apps/maestro/test/core/ (new tests)
- parallel OK with 195 only after it: merge order 195 then this, this rebases; overlaps 193 on the template, manager skill and plugin.json, so whichever merges second rebases and re-bumps

## Blocked by

- `195-full-verification-finishes-faster-for-workers-measured-the-slowest-causes-fixed-and-parallel-workers-don-t-slow-each-other-down.md`
