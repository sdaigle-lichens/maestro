# 222: notes (ignored-mode host worker)

Branch `task-222`, plugin 0.16.62. Tests: `apps/maestro/test/core/worker-worktree-222.test.ts` (new) and
`worker-worktree-244.test.ts` (re-run expectation updated).

## Decisions

### Symlink into the main checkout: re-pointed into the worktree

A link copied into a worker worktree that would resolve into the main checkout is re-pointed at the same
place in the worktree (`worktreeLinkText` in `apps/maestro/src/core/worktree-footprint.ts`). An absolute link
stays absolute, a relative one that climbs out of the worktree into main stays relative. A link the worktree
already has from an earlier prepare (copied as is) is re-pointed on the next run. Links inside nested
`.claude` folders (`provisionExcludedDirs`) are handled the same way; that copy now passes
`verbatimSymlinks`, because without it `cpSync` turned every relative link into an absolute one into main.

Why not the other two options:

- **Copy the target:** a link can point at anything (a whole tracked folder, an ignored folder holding
  dependencies or secrets). Copying it would duplicate content the worktree already has from git, or
  bring in exactly what the runtime copy refuses to copy (`node_modules`, `.venv`, dot-env files).
- **Refuse with a message:** the common case (a skill linked to a folder in the same repo) works when
  re-pointed, because the worktree has the same tracked content or the same copied `.claude` files. A
  refusal would stop a worker that can run.

When the re-pointed target does not exist in the worktree (for example an ignored `.agents/` folder that
is not a runtime entry), the link is kept, still pointing into the worktree, and reported as `NOT copied`,
as a dangling relative link already was. It never resolves into main. A link to a path outside the
repository (`/opt/...`, `~/.claude/...`) is kept as is: it is not the main checkout.

Not handled: a project folder below the git top level (the existing worktree code assumes they are the
same); a link into the git top but outside the project folder would then not be re-pointed.

### Dangling-link warning

The dangling check now runs over every listed runtime entry, also the ones already in the worktree, so
each re-run prints `NOT copied` until the target exists. `ready` is never printed on a run without it.

### `agent-forks.json` and `concept-skills.json`: a worker does not need them; not copied

- `agent-forks.json` is read through `readAgentForks` (`agent-fork-record.ts`) only by `agent-sync.ts`
  and `agent-fork.ts`: the `/maestro-update` review, `maestro-agent-forks.cjs`, the app, and Step 0's
  `forkNotice` (`maestro-step0.js`). That notice is informational ("Forked agents behind their
  template"); with no file it says nothing. The forked agent files themselves are in `.claude/agents/`,
  which IS copied.
- `concept-skills.json` is read only by `pluginSuggestions` in `skill-availability.ts` (the legacy
  code-graph migration hint of `maestro-stale-refs.cjs`, run by `/maestro-update` and the app). No hook,
  orchestrator step or agent context injection reads it.
- Records are never copied: `status.json`, claims, `epics/`, `channels/`, `maestro_sessions/` (tested).

### Launch path

`ready`'s `2. launch from` line for an ignored task now ends with the note that this worktree, after
step 1 printed `is ready` with no `NOT ready` or `NOT copied`, is the only launch path and never the
main checkout (`IGNORED_LAUNCH_NOTE` in `epics.ts`). The maestro-manager skill step 4.0 says the same.
No published text tells a manager to launch a host worker from the main checkout (searched
`plugins/maestro/skills`, `templates`, `epics.ts`); the `EpicReadyView.cwd` comment that said "where
every worker is launched" was corrected. Tracked-mode `ready` output is unchanged (tested).

### Docker path (`maestro-worker-runtime.cjs run`)

No Docker daemon in the worker's sandbox, so a real `run` was not possible. Checked from the code and
with a test that runs the same prepare step the launcher runs in the container (`workerPrepareArgs`:
`worker-worktree` from the repo root with `MAESTRO_WORKER_RUNTIME=docker`, `MAESTRO_WORKER_BASE`,
`MAESTRO_WORKER_BRANCH`, `MAESTRO_WORKER_INSTALL_FOLLOWS=1`, the worktree path an empty mount point):

- the prepare step copies the ignored task file and runtime into the worktree and prints `is ready`;
- the worker's claude starts in the main checkout (`-w <repo>`), where the ignored `.claude` exists on
  disk and is mounted (read-only), so it has its hooks, skills and scripts; `claim` then `worktree`
  adopts the prepared worktree.

No failure found, so nothing to fix there. Not checked: a real container (image, mounts, token).

## Item 4: live session, host steps for the user

The worker's sandbox has no `claude` binary and no Docker daemon, so the live check is left to the user.
Run it after this branch is merged and the plugin at 0.16.62 or later is installed
(`claude plugin marketplace update` then `/plugin` update, or a local marketplace pointing at this repo).
Use a throwaway project, never a real one:

```sh
P=$(mktemp -d)/probe && mkdir -p "$P" && cd "$P"
git init -q -b main && echo hi > app.txt && git add -A && git commit -qm init
git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/main
claude            # in it: /maestro-install, choose ignored mode (`.claude/` goes to .git/info/exclude)
```

Then, in a Claude session in `$P`:

1. Write one task with `/to-maestro-tasks` (for example "add a line to app.txt"); create an epic and link
   it: `node .claude/scripts/maestro-epic.cjs create e1` and `... link e1 001-<name>.md`.
2. `node .claude/scripts/maestro-epic.cjs ready e1`: the `2. launch from` line names `$P-task-001` and
   says it is the only launch path.
3. Run the printed prepare command. Expect `is ready`, `copied the ignored task file`, `copied N ignored
   .claude file(s)`, a commit grant written to `$P-task-001/.claude/settings.local.json`, and no
   `NOT copied`. Run it a second time: `already existed on its branch`, the grant unchanged.
4. In a new terminal: `cd "$P-task-001" && claude -n e1-001 '/maestro .claude/maestro-tasks/001-<name>.md'`.
5. Check in that session: Step 0 and the orchestrator skill load (no "install" stop), `claim` prints
   `claimed` and `$P/.claude/maestro-tasks/claims/001-<name>.md.json` exists in the MAIN checkout, the
   work happens in `$P-task-001`, and the commit lands on `task-001`
   (`git -C "$P" log --oneline task-001`). On Linux, if the plain commit fails on the branch ref, the
   worker follows the printed detached-commit plus `maestro-advance-branch.cjs` step.
6. Optional symlink check: before step 3, `ln -s "$P/app.txt" .claude/skills/applink`; after it,
   `readlink "$P-task-001/.claude/skills/applink"` must print `$P-task-001/app.txt`.

Record the result (pass, or the step that failed and its output) in this file.
