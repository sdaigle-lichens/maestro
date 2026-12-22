# Task files and the cascade

Each task is `NNN-<kebab-title>.md` under `<project>/.claude/maestro-tasks/`. The body is a prompt
for whoever ends up running it: a title, a "What to build" section describing one vertical slice, and
acceptance criteria. It names no agent — `/to-maestro-tasks` writes them workflow-agnostic on purpose,
so the orchestrator classifies at dispatch time.

`parseBlockedBy` reads dependencies out of the file (the backtick-wrapped `NNN-name.md` references in
its `## Blocked by` section; "None" gives `[]`). `status.json` stores `{ status, blockedBy, epic? }`
per filename (`epic` is owned by `setTaskEpic`, see [Epics](epics.md); every rebuild preserves it),
and `listTasks` combines the two to report what is ready:

```json
{ "001-….md": { "status": "done", "blockedBy": [] } }
```

The cascade means a task is ready only when everything it names is done. A blocker whose file no
longer exists counts as satisfied. `closeTask` marks one done and recomputes the cascade, so a single
close can unblock several tasks at once. `status.json` is written atomically with sorted keys, so
either side's save gives a stable diff.

**Merged vs done (`146`), epic tasks only.** A `status.json` entry may carry `unmerged: true` (done
tasks only; absent = merged, so old entries need no migration). `maestro-task-status.cjs done` sets
it when the task ran in a worktree (not a freeform one); `merge` and the new `mark-merged <task>`
(refuses a task that is not done) clear it and recompute the cascade. `mark-merged` also removes the task's worktree and branch, as `merge` does (`210`, see [Finishing](task-claims.md#finishing-a-worktree-task-076)). `closeTask` (the UI close)
never sets it. Inside an epic a blocker satisfies a dependent only when it is done AND not
`unmerged` (`blockersSatisfied` in `tasks.ts`, mirrored in `maestro-tasks.cjs`); a task outside an
epic ignores the flag. Every rebuild preserves `unmerged`. `MaestroTask.unmergedBlockers` lists the
done-but-unmerged blockers of an unfinished epic task; the route shows them as
"Waiting for merge of X" and `tasksFromFiles` forces such a task to `blocked` even if the tracker
said `ready`. Test: `apps/maestro/test/core/unmerged-blockers.test.ts`.

**Landing record (`192`).** A `status.json` entry may also carry `landing`: `merged` (optional `sha`),
`pr-opened` (`url`, `head`) or `refused` (`reason`), each with `at`. Only `maestro-task-status.cjs`
writes it: `merge` writes `merged` or `refused`, `land-result <task> pr-opened <url> --head <sha>` writes
`pr-opened`, and `mark-merged <task> [--merged-as <sha>]` writes `merged`. Details: [Landing](landing.md).

**Stamping (`191`, task bodies `200`).** Shared files a container reads (`status.json`, each epic's
`state.json`, and every task body: `NNN-*.md` with `## Acceptance criteria`, review files excluded) carry
a stamp, `<name>.<sha256-20>` in a git-ignored `.stamps/` folder, holding a copy of the text it names (`391`).
A stale container reads that copy, accepted only when its hash gives the stamp's name; no copy, several stamps or a
mismatch still refuses. The `done`, `post-mortem-add` and `approval-request --unreachable` commands read it. The host stamps task bodies
whenever it writes the tracker (`sync` included), and the exit hook of `maestro-task-status.cjs` runs
`stampSharedFiles` (tracker, epic states, task bodies) after `merge`, `switch-back`, `rebase`,
`mark-merged` and `land-result`; the launcher does the same before each container starts. A container
refuses a task body that matches no stamp (`assertFreshTaskBodies`), so a hand edit needs a host
`maestro-task-status.cjs sync` before a running container sees it as current; an edit by rename is
invisible to a stale container until a host stamp. A container's own writes re-stamp the file they wrote:
`maestro-task-status.cjs post-mortem <task> --file <bullets.md>` and `maestro-write-tasks.cjs`. Any other
edit made inside a container stays refused. Code: `shared-stamp.ts` (`stampTaskBodies`, `taskBodyFiles`).

`/to-maestro-tasks` does not hand-assemble the files for a fresh batch: it hands
`maestro-write-tasks.cjs` a JSON array of slices (title, body, `blockedBy` as indices into that same
array, or as strings naming a task already in the queue by filename or `NNN` — refused unless it
matches exactly one existing file), and the script assigns numbers/slugs, renders each file, and calls `sync()` in one pass —
folding what used to be two separate steps (write the files, then run `maestro-task-status.cjs sync`)
into one script call. An optional `touchedSurfaces` string array on a slice is rendered as a
`## Touched surfaces` section placed before `## Blocked by` (`145`); a slice without it is written as before.

**Where the writer puts the queue (`071`).** `maestro-write-tasks.cjs` resolves its root with
`findProjectRoot`, starting from `CLAUDE_PROJECT_DIR` (else cwd): the **nearest ancestor containing
`.claude/maestro.json`**, else the nearest ancestor containing `.git`, else the start dir. So a run
from a sub-folder never creates a sub `.claude/maestro-tasks/`. Trap: a nested folder that has its own
`.claude/maestro.json` wins over the repo root, by design (monorepo apps). The 071 task itself was
once queued at `apps/maestro/.claude/skills/.claude/maestro-tasks/` — the failure this prevents.
Test: `apps/maestro/test/core/write-tasks-root.test.ts`. Only the writer resolves this way; the
orchestrator's `maestro-task-status.cjs` and the app use their own project dir.

Because the queue lives in the project's `.claude/`, it is shared state between the desktop app's
`/maestro-tasks` route and the orchestrator — see the parent skill on keeping the two
implementations in agreement.

Files: `apps/maestro/src/core/tasks.ts`, `plugins/maestro/scripts/lib/maestro-tasks.cjs`,
`plugins/maestro/scripts/maestro-task-status.cjs`.
