# 256: what a Docker worker writes in the main checkout

Listed from the code (`apps/maestro/src/core`, `plugins/maestro/scripts`) before the mounts changed. Paths are under the main checkout.

| Folder | Written by | What |
| --- | --- | --- |
| `.claude/maestro-tasks/` | `maestro-task-status.cjs` (`claim`, `done`, `sync`, `post-mortem`, `plan`), `claims.ts`, `tasks.ts`, `shared-stamp.ts`, `maestro-write-tasks.cjs` | `status.json` (atomic rename), `claims/`, task and `*.review*.md` files, `notes/`, `views/`, `.stamps/` |
| `.claude/epics/<slug>/` | `maestro-epic.cjs` (`epics.ts`) | `state.json` (atomic), `inbox/` entries (`wx`), `.answers/`, `.verdicts/`, boundary run folders, the `.lock` directory, `.stamps/` |
| `.claude/channels/` | handoff channel writes, `handoff-channels.ts` (write then rename to `.consumed/`) | lane files, `.consumed/` |
| `.claude/maestro_sessions/<id>/` | session hooks, `session-runtime.ts`, `handoff-channels.ts` `recordActiveTask`, `meeting-mode.ts`, `session-heartbeat.ts` | `session.json` (atomic), `log.jsonl`, heartbeat pid |
| `.claude/maestro-metrics/` | `run-metrics.ts` (`metricsDirFor`: main checkout) | `metrics.json` (atomic), `lock` |
| `.claude/logs/` | `channel-write-log.ts` | `channel-write-guard.jsonl` |

Not written from a container, so no mount: `.claude/postmortems.log` (`deleteTask`, app only), `.claude/maestro.json`, `.claude/handoffs`, `.claude/reports` (app and installers), the approvals folder (outside the repo, read-only on purpose), `.git` (its own writable mounts, `189`/`281`).

Already read-only before this task: `.claude/settings.json`, `.claude/settings.local.json`, `.claude/scripts`, `.claude/hooks`, `.git`.

## The scribe stamp (cause)

Confirmed from the code, not from a live run. A Docker worker starts with `-w <main checkout>` (`workerRunArgs`), so its shell and `CLAUDE_PROJECT_DIR` are the main checkout, and the agent's shell stays there (the injected worktree note says so). code-graph 0.3.65 resolves its project as `--root`, else `CLAUDE_PROJECT_DIR`, else cwd, and prefers the cwd only when it is inside a linked worktree of that directory. A `code-graph` command run with no `--root` from the main checkout therefore stamps the main checkout's skills and `scribe-output/` against main's HEAD. Task 088's worktree behaviour needs cwd inside the worktree, which a Docker worker's shell never is.

Fix on the Maestro side: the injected worktree note told every agent to pass `--root <worktree>` to code-graph commands. `292` supersedes this for a session that STARTS in its worktree (a Docker worker's cwd and `CLAUDE_PROJECT_DIR` are now the worktree, so the note says to pass no `--root`); the `--root` line stays only for a session that moved into a worktree from the main checkout. Follow-up for the manager (code-graph): resolve the project from the worktree a session's `session.json` records, or have a worker launch cwd be the worktree. Separate host-side writes by code-graph's Stop hook in the manager session are not stopped by this task (see the manager direction).

## Refused write message

File tools: the existing write guard (`worktree-write-guard.ts`) already names the worktree. Shell or CLI writes fail with "Read-only file system" from the kernel, so the launcher sets `MAESTRO_WORKER_WORKTREE` and the injected docker note names that path.
