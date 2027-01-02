# Task files and the cascade

Each task is `NNN-<kebab-title>.md` under `<project>/.claude/maestro-tasks/`: a title, a "What to build" section describing one
vertical slice, and acceptance criteria. It names no agent on purpose, so the orchestrator classifies at dispatch time.

`parseBlockedBy` reads the backtick-wrapped `NNN-name.md` references in `## Blocked by` ("None" gives `[]`). `status.json` stores
one entry per filename, written atomically with sorted keys so either side's save gives a stable diff:

```json
{ "001-….md": { "status": "done", "blockedBy": [] } }
```

Optional fields, each preserved by every rebuild: `epic` (owned by `setTaskEpic`, see [Epics](epics.md)), `unmerged`, `landing`
(see [the landing record](landing.md#the-landing-record)).

A task is ready only when everything it names is done. A blocker whose file no longer exists counts as satisfied. `closeTask`
marks one done and recomputes, so one close can unblock several.

**Merged vs done (`146`), epic tasks only.** `done` sets `unmerged: true` when the task ran in a worktree (not a freeform one) and
prints a "done but NOT merged" notice; absent means merged. `merge` and `mark-merged <task>` (refuses a task that is not done)
clear it and recompute. `closeTask` (the UI close) never sets it. Inside an epic a blocker satisfies a dependent only when done AND
not `unmerged` (`blockersSatisfied` in `tasks.ts`, mirrored in `maestro-tasks.cjs`); a task outside an epic ignores the flag. The
route shows "Waiting for merge of X" from `MaestroTask.unmergedBlockers`, and `tasksFromFiles` forces such a task to `blocked` even
if the tracker says `ready`.

**Stamping (`191`, task bodies `200`).** Shared files a container reads (`status.json`, each `state.json`, every task body; review
files excluded) carry a stamp, `<name>.<sha256-20>` in a git-ignored `.stamps/` folder, holding a copy of the text it names (`391`).

- A stale container reads that copy only when its hash gives the stamp's name; no copy, several stamps or a mismatch refuses. `done`,
  `post-mortem-add` and `approval-request --unreachable` read it.
- The host stamps task bodies whenever it writes the tracker (`sync` included), everything after `merge`, `switch-back`, `rebase`,
  `mark-merged` and `land-result` (`stampSharedFiles`), and again before each container starts.
- A container refuses a task body that matches no stamp, and a task file whose `## Blocked by` disagrees with the tracker. So **a
  hand edit needs a host `maestro-task-status.cjs sync`** before a running container accepts it.
- A container's own writes re-stamp only through `maestro-task-status.cjs post-mortem <task> --file <bullets.md>` (appends to
  `## Post-Mortem`) and `maestro-write-tasks.cjs`. Any other edit made inside a container stays refused. `464`: the bullets file
  needs no `## Post-Mortem` heading (one at its top is ignored), and a file with no bullets is refused. Section rule:
  [Delete and `postmortems.log`](delete-and-postmortems.md).

**Writing a batch.** `/to-maestro-tasks` hands `maestro-write-tasks.cjs` a JSON array of slices: title, body, `blockedBy` (indices into
that array, or strings naming a queued task by filename or `NNN`, refused unless exactly one file matches), and optional
`touchedSurfaces` (`145`, rendered as `## Touched surfaces` before `## Blocked by`). The script numbers, renders and calls `sync()`. It
refuses a stale container view before writing anything.

**Where the writer puts the queue (`071`).** From `CLAUDE_PROJECT_DIR` (else cwd): the **nearest ancestor containing
`.claude/maestro.json`**, else the nearest containing `.git`, else the start dir, so a run from a sub-folder never creates a sub-queue.
Trap: a nested folder with its own `.claude/maestro.json` wins over the repo root, by design (monorepo apps). Only the writer
resolves this way; `maestro-task-status.cjs` and the app use their own project dir.
