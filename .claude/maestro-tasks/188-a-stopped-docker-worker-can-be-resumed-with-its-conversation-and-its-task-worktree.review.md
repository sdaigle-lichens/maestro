# Manager review brief: task 188 (round 1)

## Goal

A stopped containerized worker can be resumed with its conversation and its task worktree: only the transcript directory persists on the host, the launcher gets a resume mode, `ready`/`show` and the manager skill name the resume command, a new session may adopt an unheld task worktree, and `finish-worker` removes the transcript directory.

## Deviations

- No separate worker-name comparison in the adoption rule. The worktree and branch are named after the task, so a new session on the same task is the same worker. Adoption requires git to list the worktree on `task-NNN` and no live session to hold it.
- `isolation.test.ts` bans any source mentioning `.claude/projects`; `src/core/worker-runtime.ts` is now allowed because it names that path as the mount target.
- `task-queue` skill doc not updated by the builder (`.claude/skills` is write-protected for it); the scribe step owns it.

## Decisions

- Host location: a plain folder `~/.cache/maestro/workers/<project>-<hash8>/<worker>`, not a named volume. Cleanup is a plain `rm` with no Docker, it can be listed by hand, and `.cache` is kept apart from `~/.config/maestro` (token, approvals, signing key).
- Only that folder is mounted, at `/home/worker/.claude/projects/<repo key>`. No token, `~/.claude.json`, plugin or settings file is written there.
- Resume: `run --name N --resume <task.md>` starts `claude --resume <newest session id in that folder>` with no `/maestro` prompt; with no kept conversation it stops before starting anything.
- Adoption refuses a worktree held by a live session (naming the holder) and a leftover that is not a registered worktree.
- Cleanup removes the transcript folder only for a docker-recorded worker, only that worker's.
- Real container check, run by the user: `claude --resume` works in a brand-new container with only the transcript directory mounted (no Dockerfile `mkdir` needed). The launcher's own `run --resume` path, adoption, cleanup and hints are tested only.

## Touches

- `apps/maestro/src/core/worker-runtime.ts`, `worktree-adoption.ts` (new), `epics.ts`
- `apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts`, `maestro-session.ts`
- `plugins/maestro/scripts/maestro-worker-runtime.cjs`, `maestro-task-status.cjs`, `maestro-epic.cjs` and the regenerated libs
- `plugins/maestro/skills/maestro-manager/SKILL.md`
- `plugins/maestro/.claude-plugin/plugin.json` (0.15.28)
- Tests: `worker-resume-188.test.ts` (new), `isolation.test.ts`

## Sibling impact

- Worktree-handoff-fixes 197 merges first; 188 then rebases onto it and re-bumps `plugin.json` (shared: version, possibly `worker-runtime-cli.test.ts`, generated libs).
- 191 and 187 are blocked by 188 and touch `worker-runtime.ts`, `epics.ts`, the manager skill and the libs; they rebase onto this.
- The `180` finished-worker cleanup now also removes the transcript directory.

## Questions

- Is a plain host folder under `~/.cache/maestro/workers/` acceptable for the epic, rather than a named volume?
- Is adoption keyed on the task's worktree and branch (no worker-name check) acceptable?
