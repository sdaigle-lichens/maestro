# Report r190: 218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md

- Task: 218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md
- Written: 2026-12-11T15:13:51.539Z
- From session: containerized-workers-218

Outcome: DONE. A host epic worker under the Linux sandbox can now land a commit on its own task-NNN branch through the sandbox-excluded `maestro-task-status.cjs advance-branch` helper. It still cannot move main or another branch, write packed-refs, or write its worktree's .git, gitdir, commondir or config.worktree.

Commit: 59a14fbc on task-218 (rebased onto main c51b1a9a; first committed as 545db310). Plugin 0.16.51.

Files (13): plugins/maestro/scripts/maestro-task-status.cjs, plugins/maestro/templates/maestro/SKILL.md, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/skills/maestro-manager/SKILL.md, plugins/maestro/skills/maestro-install/references/sandbox.md, apps/maestro/test/core/advance-branch-218.test.ts (new), apps/maestro/test/core/worker-worktree-204.test.ts, .claude/scripts/maestro-task-status.cjs, .claude/skills/maestro/SKILL.md, .claude/maestro.json, .claude/skills/task-queue/sub-concepts/task-claims.md, .claude/skills/maestro-architecture/SKILL.md, .claude/skills/guard-design/SKILL.md.

Verification on 59a14fbc:
- `just verify` in the worker sandbox: lint, prettier and typecheck pass; tests 6571 passed, 1 failed. The failure is worktree-broken-registration-281, which writes a read-only /tmp path in this sandbox.
- Host run on the same commit by the user: worktree-broken-registration-281 (4), parity (44) and advance-branch-218 (19, including the live bubblewrap test) passed, 67/67.
- Full suite: GREEN, with the one sandbox-only failure passing on the host.

Findings:
- Root cause (host probe): bubblewrap skips the bind for refs/heads/task-NNN.lock because that path does not exist when the sandbox starts, so git cannot create the lock in the read-only refs/heads/. A detached-HEAD commit works, and update-ref main is refused.
- Fix: the worker commits detached, then runs `node <wt>/.claude/scripts/maestro-task-status.cjs advance-branch`. The helper fast-forwards only that worktree's task-NNN branch (compare-and-swap update-ref) and re-attaches HEAD.
  - It takes its identity only from the script's own folder.
  - It finds the admin dir by its gitdir back-pointer, never by reading <wt>/.git.
  - It runs no hooks and drops GIT_*.
  - worker-worktree writes the absolute exclusion and denyWrite on <wt>/.git and <wt>/.claude/scripts on every platform.
- @reviewer found a security FAIL in the first version, which trusted <wt>/.git: a repointed .git moved another worker's branch. It was fixed and re-reviewed SUCCESS. A post-mortem is recorded on the task.

Limits (not fixed):
- A rebase inside the sandbox still cannot move the branch: the helper is fast-forward only.
- An env-prefixed call (NODE_OPTIONS=… node …) is not excluded. That is expected exact-match behaviour, but it was not live-probed.
- Renaming the parent <wt>/.claude under bwrap was not probed.
- How the Edit(/.claude/scripts/**) deny resolves from the root is unverified.
- macOS (Seatbelt) is unchanged by reasoning, not by a live run.

Pending:
- The code-graph extract, apply and stamp for the three edited developer skills did not run.
- The plugin version overlaps with in-flight tasks 216, 217, 213, 212, 222, 283 and 284. Whoever merges later re-bumps from main.
