# Claims (`066`)

Claims give two concurrent sessions asking for "the next ready task" two **different** tasks. A claim is an overlay on
`ready`, never a fourth status: `status.json` and the cascade are untouched.

```
<project>/.claude/maestro-tasks/claims/
  .gitignore              "*", written by ensureClaimsDir() on first create
  <task-file>.md.json     { session_id, claimed_at, project_root, session_name? }
```

- **Created exclusively (`flag: "wx"`).** `EEXIST` means someone else has it: take the next ready task. Never an error.
- **`session_name`** (`084`, `113`): the stored session name wins, `--name` is only the fallback; a claim with neither
  works and reads as unnamed. An epic's manager finds the worker by it.
- **Liveness is derived, never read from the claim's content (`isSessionLive`).** In order:
  1. No `maestro_sessions/<id>/` directory: dead. A final `SessionEnd` deletes it, freeing the claim at once.
  2. A `heartbeat` file in it (`141`) is **authoritative**: mtime within `HEARTBEAT_STALE_MS` (3 min) is live; stale is
     dead **even with a fresh `log.jsonl`**.
  3. No `heartbeat` file (older runtime): `log.jsonl` modified within `CLAIM_IDLE_CAP_MS` (15 min), else dead.
- **Dead claims are reaped on read.** `readClaims` returns one once more (`live: false`), then deletes its file.
- `listTasks` adds `claim: { sessionId, claimedAt, live } | null` at read time. `closeTask`/`done` releases the claim.
- CLI: `claim <filename>` reports whether it won; `release [filename]` removes only the caller's own claim and falls
  back to `active_task`.
- `claims/` is git-ignored through the same manifest as `maestro_sessions/`; see `installing-maestro` for that and for
  why removing it is not just another `SESSION_FILES` entry.

- **A lost claim prints its next steps (`419`).** When `claim` finds the task held by a live session, it says: claim another `ready` task from `.claude/maestro-tasks/status.json` and re-run Step 2 from the claim; when every `ready` task is claimed, tell the user; never work a claimed or `blocked` one.

## The session heartbeat (`141`)

The log is written only by tool calls, so a session waiting on the user looked dead. Two constraints shape the fix:

- **The Bash sandbox has its own PID namespace**, so the claim CLI cannot see another session's process. Liveness must be readable from disk.
- **No hook fires while a session is blocked on a question**, so a hook-written timestamp cannot stay fresh.

So the SessionStart hook `maestro-session-heartbeat.js` (outside the sandbox, returns at once) spawns a **detached
watcher** of the `claude` process, skipping a wrapping shell:

| Watcher behaviour | Detail |
| --- | --- |
| Stamp | Touches `heartbeat` in every session dir (worktree + main) every 60 s (`MAESTRO_HEARTBEAT_INTERVAL_MS` overrides, for tests). |
| `claude` gone | Sets `heartbeat` mtime to 0 (dead at once) and exits. Linux also checks the process start time to catch pid reuse. |
| Single owner | Writes `heartbeat.pid` before the first tick; a later SessionStart overwrites it and the older watcher stops. A missing pid file is not a takeover. |
| Dir removed | Stops, **never recreates** a removed session dir (re-checked once after 2 s, since a worktree move can look like one). The hook itself creates the dir before spawning. |

A closed session frees its claim within about a minute (3 min if the watcher was killed). **An open but idle session
keeps its claim indefinitely, by the user's decision.** Pure logic is in `session-heartbeat.ts`; the macOS `ps` fallback
is in the hook script because core must not spawn (see `plugin-libs-parity`).

## The second parity pair

`claims.ts` and the claim logic hand-written inside `maestro-task-status.cjs` (not in `lib/`, not generated) must stay in
sync. The TS side calls `heartbeatVerdict`; the CJS side inlines it with constants from `lib/maestro-session.cjs`.
**Change one, change both.** Checked by `claims.test.ts`, `task-claims-cli.test.ts` and the two `session-heartbeat*`
tests, not by `parity.test.ts`.

## Worktree separation (`074`)

> Separation, not isolation. A worktree keeps the sessions' state apart; a host worker can still write the main checkout (`guard-design`'s probe record).

When `claim` succeeds, the orchestrator runs
`maestro-task-status.cjs worktree <filename>`: a sibling worktree `<parent>/<repo>-task-NNN` on branch `task-NNN`, with
the session's state moved into it. `worktree.ts` holds the naming and pointer helpers; the CLI does the `git`.

- **The queue never moves.** `status.json` and `claims/` always resolve to the main checkout through
  `mainCheckoutRoot(dir)`, which exists twice by hand: `worktree.ts` and `maestro-tasks.cjs`. Change one, change both.
  `install.ts`'s `realMainCheckoutRoot` differs on purpose (`213`: asks git, resolves symlinks). Do not merge the two.
- **Always a worktree for an epic task or a container (`184`)**, `freeform-check` included: the epic manager never claims a
  task, and it and the user share the main checkout.
- Every run gets one: a lone run stays in the main checkout only when no worktree can be made (not git, no commit, `origin/HEAD` unset with no remote, below the git top level, a task file with no number). The command **refuses, never reuses or overwrites**, an
  existing path or branch. The orchestrator must not fall back to the main checkout. The one exception is adoption of the
  task's own registered worktree with no live holder (`188`, [Docker workers](docker-workers.md#resuming-a-stopped-worker-188)).
- **Start point (`182`).** What `origin/HEAD` points at (`defaultBranch` in `landing-guards.ts`), never what the main checkout has
  checked out and never a guessed `main`/`master`. Unset, it refuses, creating nothing, and names
  `git remote set-head origin --auto` or `git remote set-head origin <branch>`.
- **Pushed branch (`196`).** With no local `task-NNN` but a last-fetched `origin/task-NNN`, it starts from that ref and prints
  the base. It never fetches; the output carries `git fetch origin task-NNN` for the user.
- A worktree and its branch are never removed or merged by themselves; `done` only reports them.

### Session state copies (`429`)

The session's gitignored state is copied into a worktree by `worktree` (and `freeform-check`, adoption) and back into the main checkout by `cleanUpTaskCheckout`, which `merge`, `docker-merge` (through `merge`) and `mark-merged` run. `switch-back` and `finish-worker` copy no state. Every read, copy, write and clear is no-follow (`no-follow-fs.ts`):

- **A symlink among the state files is skipped, never read.** The output names it; the other files are copied.
- **A link at the session folder, or at a folder between it and the checkout or worktree root, refuses the move.** The check runs before anything is cleared, so the state stays where it was. On copy-back the worktree is kept. A `worktree` run then says the session was NOT moved; a re-run adopts the worktree once the link is removed.
- **Links above the root are fine** (a home or temporary folder that is itself a link).
- **session.json, the pointer write and clearing the old session folder** follow the same rules.
- Open race and the other limits: [unsandboxed writes, accepted limits](../../guard-design/sub-concepts/unsandboxed-writes.md#accepted-limits).

### Dependencies (`135`)

A fresh worktree has no `node_modules` and the agent sandbox cannot install. When it has a `package.json` but no installed
`node_modules` (one holding only dot-files does not count), `worktree` and `freeform-check` end with a `STOP:` notice: do
not dispatch `@test`/`@reviewer`; the **user** runs `! <cmd>`. The package manager comes from the lockfile; with none, or
several managers' lockfiles, there is guidance and **no guessed command**. `done` refuses (exit 1, nothing marked) until
the dependencies exist. Logic: `worktree-deps.ts`.

**Sandboxed pnpm install (`311`).** The notice instead names one sandboxed `pnpm --dir "<wt>" install --frozen-lockfile
--store-dir "$GUARDRAILS_PNPM_STORE" …` for the agent only when all four hold: `GUARDRAILS_PNPM_STORE` is set,
`pnpm-lock.yaml` is the only lockfile, the folder is a linked worktree, and `MAESTRO_WORKER_RUNTIME` is not `docker`. Run it
once, alone, with a 10-minute timeout; on exit 0 re-run the Maestro command. A non-zero exit means **not installed**, even
if the `STOP:` is gone: no retry, and `! pnpm --dir "<wt>" install` goes to the user.

- **Known macOS cause (`323`).** `ERR_PNPM_INVALID_NODE_VERSION` naming two versions on two lines (`"24.12.0\nv25.8.2"`) is
  pnpm 12 under Seatbelt: `posix_spawnp` starts a run-but-not-read node (an nvm bin dir in the home) ahead of the usable
  one. The `!` fallback is expected; the fix is the user's, removing that dir from the PATH Claude Code starts with.
- For `worker-worktree`, the manager runs the command only if its own sandbox can write the sibling worktree.
- Maestro grants no install in `sandbox.excludedCommands` or `permissions.allow`, and its scripts never install.
- A failed root `postinstall` still writes `.modules.yaml`, so that file marks "linked", not "succeeded". A fetch failure or
  a kill leaves only `.pnpm`, which reads as missing.

### Freeform session presence (`098`)

A freeform `/maestro` run claims nothing. Its presence is its own `session.json`: a recorded `workflow` and **no
`active_task`**, judged by the same `isSessionLive` rule (`liveFreeformSession`, only in the hand-written CJS, no `claims.ts`
twin). Nothing goes to `claims/` or `status.json`, so it never appears as a task.

- `worktree` checks claims, then freeform sessions, so a task session isolates itself from a live freeform one.
- `freeform-check` is the freeform side, run after recording the workflow. Every freeform run creates branch `freeform-<8 chars of the id>` at `<parent>/<repo>-freeform-<id>` (`103`), sharing
  `provisionWorktree` and its refusals with `worktree`.
- `merge freeform-<id>` is the task merge minus the "task is done" check.
- **`active_task` also sets the channel scope (`144`)**: `task-<NNN>`, else `session-<id8>`. `claim` and
  `maestro-set-session-workflow.cjs --task` record it; switching task retires the previous scope's lanes. See
  `maestro-architecture`'s `channels.md`.

### Finishing a worktree task (`076`)

`maestro-task-status.cjs merge <filename|NNN>` runs **only after the user explicitly asks**: one `git merge --no-ff` in the main
checkout. It never pushes; pull requests are in [Landing](landing.md#pull-request-landing-193).

- **Refuses, changing nothing:** task not `done`; no branch for it (looked up, not guessed); uncommitted worktree changes
  (prints the path and a suggested commit the user approves; `worktree`'s untracked `maestro.json` copy is ignored); ignored
  paths only in the worktree, unless `--accept-ignored` (`163`, below); untracked main-checkout files that collide with the
  branch (each marked identical or different); git refusing to overwrite local changes. When git cannot write the main
  checkout it prints `SANDBOX-BLOCKED` with the exact `!` command.
- **Target guard first (`170`, `checkTargetCheckout`).** The main checkout must be on the default branch (`origin/HEAD`, same
  refusal when unset), not detached or mid-merge, with no tracked changes outside `.claude/maestro-tasks/` and
  `.claude/epics/`; [bookkeeping](landing.md#bookkeeping-before-a-merge-209) is committed first. Untracked files do not
  refuse. On the wrong branch it prints the `switch-back` command.
- **Branch-only merge (`170`).** A task committed on `task-NNN` in the main checkout has no worktree; only the worktree checks
  and removal are skipped. `173`: `done` is read from the branch's own tracker, so no manual `done` is needed first.
- **Tracker merge (`173`).** `status.json` is the one state file Maestro merges itself: the local copy is set aside, the merge
  runs, and local changes are re-applied task by task (`mergeTaskTrackers`; a task is never un-done). A conflict in that file
  alone resolves the same way; any other conflicting file aborts.
- **Overwrite refusal (`173`, `201`).** Other locally modified files the merge would overwrite are named with the command to run:
  `git restore` (identical to the branch), `git stash push` (different), or `git add -- <paths> && git commit -m ... --
  <paths>` for a file not in `HEAD`, because a restore would delete it. The CLI restores, stashes and discards nothing.
- **Tracker backup (`173`).** The set-aside copy is also `maestro-tracker-before-merge.json` in the git directory, removed only
  after a successful re-apply. If the process ends with it still there, an exit handler prints its path and a `diff` command,
  and a later `merge` refuses while it exists. **Never copy it over the tracker**: it predates the merge, so it would undo tasks
  the merge marked done. The user copies back by hand only entries the tracker lacks or holds in an older state, deletes the
  backup, and asks again.
- **Conflict:** the merge is aborted, main is exactly as before, and the files are listed with how to resolve (merge the base into
  the branch inside the worktree, commit, ask again). The orchestrator never resolves one unasked. `082`: when every conflicting
  file is a generated plugin lib or its `.claude/scripts/lib` mirror, it names the resolution instead: resolve `src/core`, run
  `pnpm --dir <worktree> refresh:runtime` (a Docker worker runs it itself, `437`; asked for on the host by another session that cannot run it, `452`), run `parity.test.ts`, commit, merge again.
- **Success:** `git worktree remove` (no `--force`), `git branch -d`, stale `worktree.json` pointers dropped, and `markMerged`
  clears the `unmerged` flag (`146`); if that fails it names `mark-merged <task>`.
- **Kept for a recorded worker (`238`).** While an unfinished worker is recorded for the task, `merge` and `mark-merged` keep the
  worktree and branch, because its session log lives there until the manager's post-mortem; `finish-worker` removes them.
- **Outcome delivery (`221`, `238`).** On the host every `merge` exit acknowledges the task's merge-request reports. A
  containerized worker gets a pane message only for merged, verify failed, or a refusal it can fix on its branch (uncommitted
  paths, a conflict, a task not done; `workerPaths`). Every other refusal is host-side: the worker hears nothing and the manager's output says so.
- **`mark-merged` (`210`)** runs the same clean-up. When the branch tip is not reachable from the default branch and a
  `--merged-as` sha or open PR was given, the branch is kept and the note prints `git branch -D <branch>`. A blocked worktree
  removal prints a `!` command.
- **Verify after merge (`170`).** One line: `VERIFY PASSED`; `VERIFY FAILED (exit N)` (exits 1, the merge stays);
  `VERIFY NOT CONFIGURED` (unverified, never reported as passing); or `VERIFY SKIPPED` (`298`, already green by `tested`). The
  command is `verify_command`, else a `verify` then `test` script; see `maestro-architecture`'s `step-gates.md`.
- **`switch-back` (`170`)** returns the main checkout to the default branch. It refuses while tracked changes remain, and first
  checks it can write every path the switch rewrites, because read-only sandbox mounts would stop git halfway.
  - `SANDBOX-BLOCKED` (nothing attempted) or `FAILED` (checkout unchanged): prints `! git -C <root> switch <default>`; not retried.
  - `STOPPED PARTWAY` (files half-switched): prints `! git -C <root> status` and names `switch --discard-changes` as the user's
    own decision, never run from the session.
- **`done` on a main checkout off the default branch** still succeeds and prints the commit-then-switch-back notice.
- **Trap: two path bases.** Git output and refusals use paths relative to the git top level (`diff.relative=false`); a nested
  project converts only through `projectPrefixFor`. Joining a repo path onto the project directory checks a path that does not
  exist, and passes. Worktree tasks for a nested project are not handled.
- **Trap: the CLI's `git()` trims its output**, so `git status --porcelain` loses the first column of its first line. Read
  NUL-separated output instead, as `landing-guards.ts` does (`git diff --name-only -z`).

## Worktree include (`265`)

`provisionWorktreeInclude` (`worktree-footprint.ts`) copies the git-ignored files listed in Claude Code's `.worktreeinclude` into
a new worktree, from `worker-worktree` (before the commit grant is written, Docker workers included), `worktree` and
`freeform-check`. Only the file at the main checkout's root is read, by git itself (`ls-files --exclude-from`), so gitignore
syntax works. Not supported: a file below the root, and `info/exclude` or `core.excludesFile` rules.

| Case | Result |
| --- | --- |
| Listed and git-ignored in the main checkout | copied |
| Listed and tracked, or missing in the main checkout | not copied, named as skipped |
| `..` entry, or symlink pointing outside the repo | skipped, with the reason |
| Existing file in the worktree | not overwritten |
| `.claude/settings.local.json` | merged: keys the worktree lacks are added, its own are kept |
| `node_modules`, `.venv` | never copied |

- **Secrets land in the worktree**, so also in a Docker worker's mount.
- **A `!` line cannot re-include a file under a listed folder** (git does not look inside an excluded folder): list the file itself.

## Worktree footprint (`163`)

Two things do not travel to a fresh worktree. `worktree-footprint.ts` owns both and names no tool, language or file type.

**1. Ignored files that exist only in the worktree.** A commit does not carry them and removing the worktree deletes them.
`ignoredOnlyInWorktree` lists the ignored paths absent from the main checkout (a wholly ignored directory is one `dir/`
entry). Skipped: Maestro's own state and `maestro.json`, `node_modules` at any depth (`231`), and the OS junk files
`.DS_Store`, `Thumbs.db`, `desktop.ini` (`331`, exact case).

| Command | Behaviour |
| --- | --- |
| `done` (task or freeform) | Prints the list with the exits. Never refuses. |
| `merge <task or freeform-id>` | `REFUSED`, changing nothing, unless `--accept-ignored`. |

The exits: `git add -f <path>` in the worktree and a commit the user approves, delete them, or waive. The choice is the user's:
the orchestrator never passes `--accept-ignored`, runs `git add -f` or deletes these itself.

- It compares with the main checkout rather than verifying a clean one, which would need installed dependencies. The price: a
  path in both checkouts counts as environment and its content is not checked.
- Generated output only in the worktree is listed too, by design. A path only in the main checkout never is.

**2. Git-excluded nested `.claude` directories** (`apps/web/.claude`). `provisionExcludedDirs` copies each one into the same place
at `worktree` and `freeform-check`.

- **A copy, never a symlink**: a `dir/` ignore rule does not match a symlink, so a link would show as untracked.
- A copy that `git status` in the worktree lists as untracked is removed again and printed `NOT copied`.
- Never overwrites, never touches the root `.claude`.

## Ignored task file and runtime (`244`)

In an ignored-mode install `.claude/` is git-excluded: the task file cannot be committed, and a new worktree has no
`.claude/scripts`, skills or settings. `provisionIgnoredTask` runs from `worker-worktree` (also on a re-run) and copies the task
file (only when `isIgnoredFile` holds) plus `SESSION_RUNTIME_ENTRIES`. `ready` says so beforehand (`copiesIgnoredTask`).

- **Never copied:** the queue, epics, channels and session state (read from the main checkout); `node_modules`, `.venv`; secret
  dot-env files (templates still copy); `agent-forks.json` and `concept-skills.json`.
- **Never overwritten, never refreshed.** Later edits in the main checkout's `.claude` do not reach an existing worktree; edits
  made in the worktree are lost with it.
- **Links (`222`):** a link into the main checkout is re-pointed to the same place inside the worktree, never followed. With no
  target there it is reported `NOT copied`, on every run until the cause is gone. A link outside the repository is kept as is.
- **Failure:** a task file that cannot be copied, a copy of it git would not ignore, or a failing `git ls-files` prints
  `NOT ready` and leaves the worktree in place; do not launch.
- **Known limits:** a project below the git top level is out of scope. An existing nested `.claude` folder is skipped, so an
  absolute link inside it is not repaired.

## Landing cleanup (`282`)

What `maestro-task-status.cjs` removes when a task lands, and what it refuses.

| Step | Rule |
| --- | --- |
| Config lock check (`configLockGate`, `388`) | Only where the run writes `.git/config`: `worktree` recording an upstream (host, from a remote-tracking start point, or `branch.autoSetupMerge` always or inherit), and `merge`/`mark-merged` deleting a branch that has a `branch.<name>.*` section. A `.git/config.lock` that is an empty, read-only regular file is re-checked every 500 ms for 10 s (`MAESTRO_CONFIG_LOCK_WAIT_MS`, at most 60 s). Still there: exit 1, naming a running sandboxed command first (a manager's Monitor watch; any `bwrap` process naming the file), `! rm -f <path>` last. The script never deletes it. Anything else passes. |
| Ignored files (`deleteIgnoredFiles`) | Before `git worktree remove`, only when `git status --porcelain` is empty in the task worktree: `git clean -ffdXq` there, never in the main checkout. A failed clean is a note, not a stop. |
| Container `node_modules` (`removeLandedTaskModules`) | Once the worktree is gone, removes every modules folder whose `.maestro-task` mark names the task. A worker still recorded keeps its folders for `finish-worker`. |
| Dropped record (`removeWorker`) | Removing a Docker worker's record also removes its modules folder, since `finish-worker` can no longer name it. |

- With the placeholder lock present (git 2.47), `worktree add` with no upstream, `worktree remove`, `stash`, `commit`, `merge` and
  `update-ref` succeed; `branch --track` and `remote add` fail; `branch -d` exits 0 but leaves the config section.
- Trap: a modules folder made before `282` has no mark, so only `finish-worker` or a manual removal reaches it.

## Linux worker commit: `advance-branch` (`218`)

Under the Linux sandbox (bubblewrap) a host worker cannot commit on its own task branch, because the branch ref cannot be
updated. A detached-HEAD commit works in both layouts:

| Layout | Why the ref update fails | Error |
| --- | --- | --- |
| The common `.git` is writable and the granted `refs/heads/task-NNN` is its own bind mount. What a live Claude Code session gets (`293`) | git cannot rename the lock over a mount point (`Device or resource busy`) | `fatal: couldn't set 'refs/heads/task-NNN'` |
| `refs/heads/` is read-only, only the grant's own paths are bound | bubblewrap skips a bind for a path missing at sandbox start, so the `.lock` grant is absent | `Unable to create '…/refs/heads/task-NNN.lock': Read-only file system` |

In the first layout the sandbox does not protect main's ref. The ref-file grant that makes the mount busy stays, because macOS needs it.

Worker sequence:

1. `git commit`.
2. When it fails because the branch ref cannot be updated: `git switch --detach` and the same commit in one call.
3. The excluded command, as its own Bash call: `node <installed plugin>/scripts/maestro-advance-branch.cjs --task NNN --worktree <realpath wt>`.

The helper moves only the worktree's own `refs/heads/task-NNN` to the detached HEAD, fast-forward only, by compare-and-swap
`update-ref --no-deref`, creating the branch when missing, then re-attaches HEAD.

- **Identity is the exact command text only**, never cwd or environment. Any other or extra argument is refused.
- **Never follows `<wt>/.git`.** It finds the one admin folder under `<repo>/.git/worktrees/` whose `gitdir` back-pointer is
  `<realpath wt>/.git` and whose commondir is `<repo>/.git`. Every git call passes explicit `--git-dir`/`--work-tree`,
  `core.hooksPath=/dev/null` and `core.fsmonitor=false`, with every `GIT_*` variable dropped.
- **Fixed reflog message and identity**: nothing the worker wrote reaches git.
- **Refuses:** a non-fast-forward, HEAD on another branch, a ref, log or HEAD that is a symlink or not a regular file, a worktree not
  named `<repo>-task-NNN` for that task, a repointed `.git`.
- **HEAD is re-attached by its own lock** (`HEAD.lock`, `O_EXCL`, renamed over `HEAD`), so a symlink there is replaced, never followed.

**Why it lives in the installed plugin.** It runs outside the sandbox, so anything a worker can write is untrusted input. A host
probe showed a worker can rename `<wt>/.claude` (or any writable ancestor) and plant its own script at the excluded path; a
read-only bind does not stop that rename. The excluded command must name a file no worker can write or rename at any level.

**The grant**, written by `worker-worktree` into the worktree's git-ignored `settings.local.json` on every platform:

- `sandbox.excludedCommands`: the exact command above with absolute paths. Deliberately not in `maestro-sandbox-allow`'s EXCLUDED
  list, because a relative entry could run a planted script.
- **Only when safe (`advanceHelperFor`).** Not when the plugin with the helper is not installed, nor when a folder the worker can write
  holds it: the worktree, its parent, `TMPDIR`, `/tmp/claude`, and every `allowWrite` and `additionalDirectories` in user, project,
  local and managed settings. Otherwise prepare prints `advance-branch NOT granted` and fails closed.
- Second layers for the helper only, not boundaries: `denyWrite` on `<wt>/.claude/scripts` and `<wt>/.git`, and the deny rule
  `Edit(/.claude/scripts/**)`.

**A plugin update changes the path** (the version is in it): the command then fails to start until prepare is re-run.

**Limits (not fixed):**

- Writable folders are read at prepare time, from settings files. `--add-dir` or `/add-dir` is not detected, nor a grant added to
  main's local settings later (inferred, not tested).
- A rebase inside the sandbox still cannot move the branch: the helper is fast-forward only.
- An env-prefixed command (`NODE_OPTIONS=… node …`) is not excluded (expected Claude Code behaviour, not probed).
- Untested: a `managed-settings.d` drop-in, a symlink swapped in after the checks, the root resolution of the `Edit` deny, and
  macOS live (reasoned only).

**Prepare under the sandbox (`310`).** `worker-worktree <task>` is sandbox-excluded (`node .claude/scripts/maestro-task-status.cjs
worker-worktree *`, alone in the call), so it must refuse what a worker could have planted in an existing worktree:

- **No write follows a link out of the worktree.** Every write, copy, removal and folder creation there goes through
  `no-follow-fs.ts`: the config copy, the provisioning above, and the grant's `settings.local.json`. A refusal names the path,
  reports NOT ready and leaves the target unchanged. macOS has no `/proc`: see `guard-design`'s accepted limits.
- **Git paths come from the main checkout.** `worktreeAdminFor` uses the back-pointer, as the helper does, never the worktree's
  `.git` file; a `.git` naming anything else is refused with the `git worktree repair` hint. `maestro-advance-branch.cjs` keeps its
  own copy of this on purpose: the excluded helper must be self-contained (`guard-design`, row 7).
- **No code from the worktree runs** (`worktreeGitRunner`: explicit git dir, hooks and fsmonitor off, `GIT_*` location variables
  stripped), and prepare never installs.
- The relative-path caveat and the `git worktree add` hook scope: `maestro-install`'s `sandbox.md`, "Relative entries and what
  `worker-worktree *` covers".
- **Re-run hint.** SANDBOX-BLOCKED prints the relative command `ready` prints, so it matches the exclusion.
