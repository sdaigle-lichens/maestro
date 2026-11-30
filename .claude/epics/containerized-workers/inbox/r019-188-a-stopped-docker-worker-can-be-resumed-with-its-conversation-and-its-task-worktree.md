# Report r019: 188-a-stopped-docker-worker-can-be-resumed-with-its-conversation-and-its-task-worktree.md

- Task: 188-a-stopped-docker-worker-can-be-resumed-with-its-conversation-and-its-task-worktree.md
- Written: 2026-11-30T14:39:10.930Z
- From session: containerized-workers-188

# Report: task 188, a stopped Docker worker can be resumed

Outcome: done on branch task-188, rebased onto main at f161d7f (197 merged). Commits: 173fd4b (feature) and ee20a8dd21962f27a73eb4f69d78550b5c62b93e (plugin bump to 0.15.29).

Verified: commit ee20a8dd21962f27a73eb4f69d78550b5c62b93e. The full `just verify` is green on it: lint, check and typecheck clean, 221 test files, 4373 tests passed, 5 skipped, 0 failed. parity.test.ts passes (44) after `pnpm refresh:runtime` on the rebased tree.

## What was verified on a real container versus only in tests

On a real container (run by the user, plain `docker run`, not through the launcher): `claude --resume` works in a brand-new container when only the transcript directory is mounted at /home/worker/.claude/projects/<repo key>. A first container created a session (PINEAPPLE) and left <sid>.jsonl on the host (mode 600); a second, fresh container resumed it and answered PINEAPPLE again, exit 0. No Dockerfile change was needed.

Tests only, never run on a real container: the launcher's own `run --resume` path (launch args, mounts, the no-kept-conversation early stop, with a stub docker), worktree adoption (real task-status script on real git repos), finish-worker cleanup, and the ready/show resume hints. The manager skill wording is checked by reading only. The maestro-epic.cjs finish-worker CLI path is not exercised by a test.

## What changed

- Per-worker transcript folder at ~/.cache/maestro/workers/<project>-<hash8>/<worker>, mounted at the container's transcript path. A plain folder, not a named volume: cleanup is an `rm` with no Docker, it can be listed by hand, and .cache is kept apart from ~/.config/maestro (token, approvals, keys). Only that folder is mounted; no token, ~/.claude.json, plugin or settings file.
- Launcher `run --name N --resume <task.md>` starts `claude --resume <newest session id>` with no /maestro prompt; with no kept conversation it stops before docker.
- ready and show print the resume command for a docker worker with a kept conversation; the manager skill documents resuming and what finish-worker removes.
- Worktree adoption fallback in the task-status worktree step (new worktree-adoption.ts): adopts a registered task-NNN worktree when no live session holds it, never one a live session holds.
- finish-worker removes only that worker's transcript folder, for docker workers only.
- Docs: task-queue SKILL.md, task-queue sub-concepts/epics.md, maestro-architecture SKILL.md. plugin.json 0.15.29, libs and mirrors refreshed.

## Deviations the user must accept

- The acceptance criterion says a new session "with the same worker name" may adopt the worktree. Adoption is keyed on the task's worktree and branch instead, with no worker-name comparison: the worktree and branch are named after the task, and the epic records one worker per task. The manager reviewed this as on-track (m013).
- apps/maestro/test/isolation.test.ts, which bans any source file mentioning .claude/projects, now allows src/core/worker-runtime.ts, which names that path only as the mount target.

## Findings from the reviewer (non-blocking, documented)

- Two new sessions adopting the same worktree at the same instant are not locked; the pointer is written after the check.
- Sanitized worker names can collide on one transcript folder (for example "a b" and "a-b").

## Not done

- The manager asked to check that the container's copy of settings.local.json keeps 197's channel Edit allow rule. Checked by reading only: filterSettingsLocal in worker-runtime.ts drops just `hooks` and the read block and keeps the rest, so an `allow` entry is kept. 188 did not change that function. Not run against the real merged settings file.

## Post-mortem notes

- The builder used one `cd` against the rules early on; later calls did not.
- Worktree runs hit the sandbox on every git write (index, rebase), so staging, committing and rebasing went through the user as `!` commands.
