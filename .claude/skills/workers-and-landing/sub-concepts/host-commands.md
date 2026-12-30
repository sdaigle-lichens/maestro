# Host commands that merge and clean up

Which landing and clean-up commands run on the host, in what form, and what they refuse. The pinned image build
and prune: [Image build](image-build.md).

| Command | Form |
| --- | --- |
| Host `merge` | the user's `!` line, not a sandbox exclusion (`289`) |
| `docker-merge` | sandbox exclusion (`330`) |
| `finish-worker` | pinned sandbox exclusion, git only (`330`) |
| `worktree`, `freeform-check` in a Docker worker | plain `node .claude/scripts/maestro-task-status.cjs --project <main> <id>`, no `! `: the container's sandbox is off (`324`). Other ids stay `!` lines. |

**A pinned `!` merge, verify, regenerate or teardown** refuses git words with `$` or globs, `-c`, `GIT_*`, and
non-built-in git subcommands (help, bundle, archive included); contract: `guard-design`'s pinned-run refusal. On
Linux with no runtime folder the merge preview shows the blocker.

## `docker-merge`

`merge-plan` prints it as its own step (`PlanInput.dockerMerge`): separate when the exclusion is in effect, else
part of the user's `!` line. A sandboxed `merge` of a Docker task refuses and names it.

With changes to set aside (`388`) the step is `docker-merge <task> --set-aside <path>...`, and the plan prints no
`set-aside` or `restore-stash` step. The exempt run reads the plan again and refuses unless the paths match,
stashes them as `maestro-merge-<branch>` (hooks and fsmonitor off), merges, and pops that stash by its commit on
exit, whatever the merge did.

- A pop conflict keeps the stash, names each kept entry with `git -C <top> stash apply <sha>`, and exits 1.
- A stash missing at restore exits 1 and names its commit.
- An earlier stash of that name refuses the run, naming its entries the same way.
- Stash lookups match the exact `maestro-merge-<branch>` name, never a substring or `refs/stash`.
- No sandboxed git step may run in between: a sandboxed `git stash push` can leave the `.git/config.lock`
  placeholder (`381`).

## `close-worker`

Closes a merged Docker worker's recorded pane (`closeWorkerPane`, `worker-delivery.ts`).

- **It must run before `finish-worker`**, which drops the recorded pane id: a close after it refuses.
- Only this gate requires a `w<id>:p<id>` pane (letters and digits, `wR:p3M`); `isValidPaneId` is wider.
- **A sandboxed manager needs the launch-record read entry (`327`).** `~/.config/maestro/launches` is hidden
  unless the project's `settings.local.json` lists it in `sandbox.filesystem.allowRead`. Install and update add
  it (never `allowWrite`); a project not updated since refuses with `NOT closed`, and `UNREADABLE_LAUNCH_FIX`
  (`merge-trust.ts`) names `/maestro-update`. A missing record still closes when the epic records the worker as
  Docker; only a host or an unreadable record refuses.

## Pinned `finish-worker`

`excluded finish-worker` prints `node <plugin>/scripts/maestro-epic.cjs --project <main> finish-worker`, run from
the main checkout only. Listed in `protected-plugin.ts` (`EXCLUDED_IDS`, `ENTRY_SHAPE`); floor 0.16.177
(`PINNED_COMMANDS_MIN_VERSION`, not raised by `447`); its gate is `exemptFinishCheck`.

- **It only** removes a merged worker's task worktree (`git worktree remove`, no `--force`) and deletes its
  `task-NNN` branch with `-d`. No teardown, compose call, project command or epic record change: those read
  files a sandboxed session can write.
- **A host worker** (`447`) is accepted only when the epic records it `finished_at` (the plain form sets it once the
  user confirmed the session stopped), and no other unfinished worker recorded for the same task (tasks compared by
  number) in any epic or task scope. A missing launch record passes for a host worker; `add-worker` under an existing
  name clears `finished_at`, so a relaunch is refused again until it is finished.
- **It refuses** for no recorded runtime, a worker not recorded as docker or host, a launch record that cannot be read
  or disagrees with the epic record's runtime (both directions), a host worker whose scope or `state.json` cannot be
  read (a `workers` that is not a list of objects is named), a host worker not finished or with another unfinished worker on the
  task (the message says to stop the session and run the plain form first), a task not recorded as merged, a branch
  not merged into the main checkout's HEAD, or a worktree that is not the task's own.
- **Stale entry (`331`):** when git's entry at exactly the task's expected path is stale, it prunes before
  `git branch -d`. `git worktree prune` clears every stale entry in the repository, not only that one.
- **OS junk (`339`):** a real folder at that path holding only `OS_JUNK_FILES` (exact names, regular files)
  counts as gone: files unlinked one by one, folder removed with `rmdir`. Anything else refuses.
- **A sandboxed `finish-worker` probes first**: it creates one file in git's worktree admin folder and in
  `.git/worktrees`. When either cannot be written it never starts `git worktree remove`, which deletes the files
  before it fails on the entry, and names the exempt form.
- **The plain form's hand-over (`447`)** names the exempt form for a worker recorded docker or host. For a host worker
  whose launch record says docker, the exempt form always refuses, so it prints `! git` lines instead, unforced and only
  for what is left. A worker recorded with no runtime keeps the raw git lines. The plain form does not check for another
  unfinished worker, before its removal or before printing `! git` lines.
