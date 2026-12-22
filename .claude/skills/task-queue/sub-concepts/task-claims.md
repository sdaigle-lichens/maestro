# Claims (`066`)

Claims are how two concurrent sessions asking for "the next ready task" get two **different** tasks,
without touching `status.json` or the `done`/`ready`/`blocked` enum — a claim is an overlay on
`ready`, never a fourth status.

```
<project>/.claude/maestro-tasks/claims/
  .gitignore              "*", written by ensureClaimsDir() on first create
  <task-file>.md.json     { session_id, claimed_at, project_root, session_name? }
```

`session_name` (`084`) is optional and records the claiming session's name so an epic's manager can
find the worker by name. Since `113` the CLI fills it in: `storedName()` (the `maestro-<id8>` or
custom title the session-name hook put in `session.json`, see `maestro-architecture`) wins, and
`--name "<session name>"` is only the fallback; the orchestrator never reads its name from
`ListAgents`. A claim with neither still works and reads as unnamed. It is
exposed as `claim.sessionName` on `MaestroTask` only when set. See [Epics](epics.md).

- **Created with an exclusive `fs` create (`flag: "wx"`).** The create either succeeds (this session
  won the race) or fails with `EEXIST` (someone else has it — take the next ready task instead).
  `EEXIST` is never an error condition here.
- **Liveness is derived, never trusted from the file's own content (`isSessionLive`).** In order:
  1. No `maestro_sessions/<id>/` directory → dead. A final `SessionEnd` deletes it, so that claim
     frees at once.
  2. A `heartbeat` file in it (`141`) is **authoritative**: mtime within `HEARTBEAT_STALE_MS`
     (3 min) → live; stale → dead **even with a fresh `log.jsonl`**.
  3. No `heartbeat` file (a runtime predating `141`) → the old rule: `log.jsonl` modified within
     `CLAIM_IDLE_CAP_MS` (15 min). No log either → dead.

  Constants live in `handoff-channels.ts`; file names (`SESSION_HEARTBEAT_NAME`,
  `SESSION_HEARTBEAT_PID_NAME`) in `session-paths.ts`; the rule in `heartbeatVerdict`
  (`session-heartbeat.ts`). See [The session heartbeat](#the-session-heartbeat-141) below.
- **Dead claims are reclaimable, not an error state.** `readClaims` reaps them on read: a claim
  found dead is still returned once more (`live: false`, so a caller mid-read can show it dying),
  then its file is best-effort deleted, so the next read — and the next `claimTask` attempt — sees a
  clean slate with no user action.
- **`listTasks` overlays a claim at read time**, adding `claim: { sessionId, claimedAt, live } |
  null` to `MaestroTask`. The status enum and the `blockedBy` cascade are untouched — a claimed task
  is still `ready`, with a claim on it. `closeTask`/`done` releases the task's claim as part of
  closing.
- `maestro-task-status.cjs` gains `claim <filename>` (exclusive create, reports whether it won) and
  `release [filename]` (removes only the calling session's own claim, refusing a foreign one;
  falls back to `active_task` the same way `done` does).
- `claims/` is ephemeral, project-local, git-ignored the same way `064` ignores `maestro_sessions/`
  — see `installing-maestro`'s manifest sub-concept for the gitignore-manifest/`ensureXDir()` split
  this reuses, and its uninstall-and-purge sub-concept for why removing it isn't just another
  `SESSION_FILES` entry.

## The session heartbeat (`141`)

The log is written only by tool calls, so a session waiting on the user (human or manager review, a
start-skill question) or dispatching nothing looked dead after 15 minutes — or at once with no log —
and lost its claim. Two constraints ruled out the obvious fixes:

- **The Bash sandbox has its own PID namespace**, so the claim CLI cannot see another session's
  `claude` process. Liveness has to be readable from disk.
- **No hook fires while a session is blocked on a question**, so a hook-written timestamp cannot
  stay fresh while it waits.

So the SessionStart hook `maestro-session-heartbeat.js` (runs outside the sandbox, returns at once)
spawns a **detached watcher** of the `claude` process (skipping a wrapping shell, `watchedPid`):

| Watcher behaviour | Detail |
| --- | --- |
| Stamp | Touches `heartbeat` in every session dir (`sessionDirsFor`, so worktree + main) every `HEARTBEAT_INTERVAL_MS` (60 s; `MAESTRO_HEARTBEAT_INTERVAL_MS` overrides, for tests). |
| `claude` gone | Sets `heartbeat` mtime to 0 (dead at once) and exits. Linux also checks the process start time to catch pid reuse. |
| Single owner | Writes its pid to `heartbeat.pid` before the first tick; a later SessionStart (resume, compact) overwrites it and the older watcher stops at its next tick. A missing pid file is not a takeover. |
| Dir removed | Stops without touching anything — **never recreates** a removed session dir (re-checked once after 2 s while `claude` lives, since a worktree move can look like one). The hook itself does create the dir (`ensureSessionPaths`) before spawning. |

Result: a closed session frees its claim within about a minute (at most 3 min if the watcher was
killed), instead of 15. **An open-but-idle session keeps its claim indefinitely, by design** (the
user's decision): open means live, however long it waits. Pure logic: `heartbeatTick`,
`heartbeatVerdict`, `parentProbe` in `session-heartbeat.ts`, bundled into `maestro-session.cjs`;
the macOS `ps` fallback is in the hook script because core must not spawn (see
`plugin-libs-parity`). Plugin `maestro` 0.13.8.

## The second parity pair

`apps/maestro/src/core/claims.ts` (`claimTask`/`releaseTask`/`readClaims`/`isSessionLive`) and the
claim/release logic hand-written directly inside `plugins/maestro/scripts/maestro-task-status.cjs` —
not in `lib/`, and not generated; there is no `plugin-entries/claims.ts` — must independently stay in
sync the way the cascade pair does. Both apply the same three-step liveness rule (`141`): the TS side
calls `heartbeatVerdict`, the CJS side inlines it with `HEARTBEAT_STALE_MS`/`SESSION_HEARTBEAT_NAME`
from `lib/maestro-session.cjs` — change one, change both. Parity is checked in
`test/core/claims.test.ts` and `test/core/task-claims-cli.test.ts` (heartbeat cases in
`session-heartbeat.test.ts` and `session-heartbeat-cli.test.ts`), not by `parity.test.ts`'s
snapshot-diff pattern, since there is no legacy CJS claims module being replaced.

## Worktree separation (`074`)

> Separation, not isolation. The worktree keeps the sessions' state apart; it does not confine a session's writes. A host worker can still write the main checkout (probe, 2026-12-11, Linux: `guard-design`'s probe record).

When `claim` succeeds but **another live session is active** (holds a claim, or is a live freeform
session, below), the orchestrator runs
`maestro-task-status.cjs worktree <filename>` (template Step 2), which creates a sibling git worktree
`<parent>/<repo>-task-NNN` on branch `task-NNN` and moves the session's state into it
(`apps/maestro/src/core/worktree.ts` holds the pure naming/pointer helpers; the CLI does the `git`).

- **The queue never moves.** `status.json` and `claims/` always resolve to the *main checkout*, even
  when the code runs from inside a worktree — `mainCheckoutRoot(dir)` reads a linked worktree's
  `.git` file (`gitdir: <main>/.git/worktrees/<name>`) to find it. It exists twice, by hand:
  `worktree.ts` and `maestro-tasks.cjs` (which `tasksDirFor` goes through). Change one, change both.
  `install.ts`'s `realMainCheckoutRoot` is a different function on purpose (`213`): it asks git for the
  common directory and resolves symlinks. Do not merge the two.
- **Always a worktree for an epic task or a container (`184`).** A task whose `status.json` entry has
  an `epic`, and any run inside a worker container (`MAESTRO_WORKER_RUNTIME=docker`, also for
  `freeform-check`), gets a worktree even with no other live session: the epic manager never claims a
  task, and it and the user share the main checkout. `containerWorkerReason`/`epicTaskReason` in
  `maestro-task-status.cjs` decide it; the message names the reason in place of the other session.
- Otherwise the command is a no-op (prints "no worktree needed") when no other live session is active, and
  **refuses, rather than reuses or overwrites,** a worktree path or branch that already exists —
  it tells the user and the orchestrator must not fall back to the main checkout.
- **Start point (`182`).** The branch starts from the default branch, which is what `origin/HEAD`
  points at and nothing else (`defaultBranch` in `landing-guards.ts`), never from whatever the main
  checkout has checked out and never a guessed `main`/`master`. With `origin/HEAD` unset, `worktree`
  refuses, creating nothing, and names `git remote set-head origin --auto` or
  `git remote set-head origin <branch>`.
- **Pushed-branch start (`196`).** With no local `task-NNN` but a last-fetched `origin/task-NNN`, the
  worktree starts from that ref (work pushed from another machine) and prints the base it used. It
  never fetches: the output carries the exact `git fetch origin task-NNN` for the user to run. With
  neither ref, the default-branch start applies and the output says nothing was fetched.
- A worktree and its branch are **never auto-removed or merged by themselves**; `done` just reports
  branch + path to the user.
- **Dependencies (`135`).** A fresh worktree has no `node_modules`, and the agent sandbox cannot
  install. `worktree` and `freeform-check` therefore end by printing a `STOP:` notice when the new
  worktree has a `package.json` but no installed `node_modules` (a directory holding only dot-files
  such as pnpm's run-state does not count; a package entry or `.modules.yaml`/`.package-lock.json`/
  `.yarn-integrity` does). The notice tells the orchestrator not to dispatch `@test`/`@reviewer` and
  gives the command the **user** runs as `! <cmd>`. Nothing is installed or linked. The package
  manager comes from the lockfile (`pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`,
  `bun.lock`/`bun.lockb`); with none, or lockfiles of several managers, the notice gives guidance
  and **no guessed command**. No `package.json` means no notice.
- **Sandboxed pnpm install (`311`).** The user's step is the default. The notice changes only when all
  four hold: `GUARDRAILS_PNPM_STORE` is set and non-empty, `pnpm-lock.yaml` is the only lockfile, the
  folder is a linked worktree (`.git` is a file), and `MAESTRO_WORKER_RUNTIME` is not `docker`. Then the
  notice names one sandboxed `pnpm --dir "<wt>" install --frozen-lockfile --store-dir "$GUARDRAILS_PNPM_STORE" …`
  command for the agent to run once, alone, with a 10-minute timeout. On exit 0 the agent re-runs the
  Maestro command. A non-zero exit means **not installed**, even if the `STOP:` is gone: no retry, and
  the `! pnpm --dir "<wt>" install` fallback goes to the user. Every other case keeps the text above.
  - **Known macOS cause (`323`).** `ERR_PNPM_INVALID_NODE_VERSION` naming two versions on two lines (`"24.12.0\nv25.8.2"`)
    is pnpm 12 under the Seatbelt sandbox: `posix_spawnp` starts a run-but-not-read node (an nvm bin dir in the home)
    ahead of the usable homebrew node. The `!` fallback is expected there; the fix is the user's, removing that dir
    from the PATH Claude Code starts with. Notice text: `PNPM_NODE_VERSION_CAUSE` in `worktree-deps.ts`.
  - **`worker-worktree` reader.** The epic manager preparing a host worker's worktree gets the same
    branch, plus a precondition: it runs the command only if its own sandbox can write the sibling
    `<repo>-task-NNN` worktree; otherwise it relays the `!` command.
  - **No install is granted.** Maestro adds no install to `sandbox.excludedCommands` or `permissions.allow`,
    and the Maestro scripts never install. Several run unsandboxed.
  - **Partial install.** A failed root `postinstall` still writes `.modules.yaml`, so that file marks
    "linked", not "succeeded". A fetch failure or a kill leaves only `.pnpm`, which reads as missing.
    An install that took the fallback leaves no completion marker.
- **`done` refuses** (exit 1, nothing marked) while the session's worktree still lacks dependencies,
  printing the same notice; re-run `done` after the install (by the user, or by the agent under the
  opt-in). Logic: `worktree-deps.ts`
  (`detectPackageManager`, `dependencyStatus`, `missingDependenciesNotice`, `sandboxedInstallApplies`), bundled into
  `maestro-session.cjs`; plugin `maestro` 0.13.3.

### Freeform session presence (`098`)

A freeform `/maestro` run (no task file) claims nothing, so a task session could not see it and both
would edit the main checkout. Its presence is its own `maestro_sessions/<id>/session.json`: a
recorded `workflow` and **no `active_task`** (a task session records `active_task` in the same call
and is found through its claim instead). `liveFreeformSession` in `maestro-task-status.cjs` reads it
with the same `isSessionLive` rule as a claim (directory exists, then a fresh `heartbeat`, else
`log.jsonl` within the idle cap), so an open freeform session waiting on the user stays visible.
Nothing is written to `claims/` or `status.json`, so a freeform run can never appear as a task.

**`active_task` also sets the channel scope (`144`).** `channelScopeOf` maps it to `task-<NNN>`;
without it a session's lanes are `session-<id8>`. Since `147` a successful
`maestro-task-status.cjs claim` records it too (`recordActiveTask`), as does
`maestro-set-session-workflow.cjs --task`; switching task retires the previous scope's lanes. See `maestro-architecture`'s `channels.md`.

- `liveForeignClaim` (used by `worktree`) falls through to `liveFreeformSession` after the claims, so
  a task session is told to isolate itself when a freeform session is live.
- `maestro-task-status.cjs freeform-check` is the freeform side (template Step 2, run after recording
  the workflow). With no other live session it prints "no worktree needed" (the first session never
  moves). `103`: with another live session it creates a worktree of its own, named from the session id
  instead of a task number: branch `freeform-<8 alnum chars of the id>`, path
  `<parent>/<repo>-freeform-<id>` (`freeformBranchFor`/`freeformWorktreePathFor`/`isFreeformBranch` in
  `worktree.ts`, exported through `maestro-session.cjs`). It shares `provisionWorktree` with the task
  `worktree` command, so refusals (path or branch already exists), the state move and the
  `worktree.json` pointer (`task` = the branch, plus `freeform: true`) are identical.
- `merge freeform-<id>` is the same `mergeWorktreeTask` as for a task, minus the "task is done" check
  (there is no queue entry); refusals and conflicts are reported the same way. A freeform worktree
  writes nothing to `claims/` or `status.json`, so it never appears in the queue or `maestro-epic show`.
- This logic is in the hand-written CJS only (no `claims.ts` twin); the hook-script change shipped as
  plugin `maestro` 0.11.15, the freeform worktree as 0.11.20.

### Finishing a worktree task (`076`)

`maestro-task-status.cjs merge <filename|NNN>` — a CLI subcommand (no new lib export, so no
`build:plugin-libs`), run by the orchestrator **only after the user explicitly asks** (template Step 8,
worktree only, offers it, never does it). Decided from how worktree tasks behave: the branch is a plain local
`task-NNN` the CLI already knows, the worktree is a sibling checkout, and `done` has marked the queue
in the main checkout — so the merge is one `git merge --no-ff` in the main checkout.

- **Refuses, changing nothing:** task not `done` in `status.json`; no branch for it (found via
  `git worktree list` or `refs/heads`, not a guessed path); uncommitted changes in the worktree (the
  untracked `.claude/maestro.json` copy `worktree` made is ignored); ignored paths that exist only in
  the worktree, unless `--accept-ignored` (`163`, below); or git itself refusing because the merge
  would overwrite local changes.
- **Target guard first (`170`, `checkTargetCheckout` in `landing-guards.ts`).** The main checkout must
  be on the default branch (`origin/HEAD`; unset, it refuses with the `git remote set-head` commands; not detached, not mid-merge), with no tracked changes outside
  `.claude/maestro-tasks/` and `.claude/epics/`. Untracked files do not refuse; the verify notice names
  them. A refusal on the wrong branch prints the `switch-back` command (below).
- **Branch-only merge (`170`).** A task committed on `task-NNN` in the main checkout has no worktree.
  `merge` merges it the same way and skips only the worktree checks and removal.
- **Main-checkout merge after switch-back (`173`).** `done` is read from the branch's tracker
  (`trackerMarksDone`), so a task whose `done` is only on its branch lands with no manual `done` first.
  `status.json` is the one state file Maestro merges itself: when the main checkout and the branch both
  changed it, the local copy is set aside, the merge runs, and the local changes are re-applied task by
  task over the merged copy (`mergeTaskTrackers`; a task is never un-done). A conflict in that file alone
  is resolved the same way; any other conflicting file still aborts. Other locally modified files the
  merge would overwrite make `merge` refuse before git does, naming each file, whether it matches the
  branch's copy, and the `git restore` (identical) or `git stash push` (different) command to run.
  `201`: a path the branch has no copy of is never "identical". A file new in this checkout (not in
  `HEAD`) gets `git add -- <paths> && git commit -m ... -- <paths>` instead of a restore, because a
  restore would delete it. Each path is its own quoted argument. Nothing is restored, stashed,
  committed or discarded by the CLI.
  - **Tracker backup (`173`).** The set-aside copy is also written to `maestro-tracker-before-merge.json`
    in the git directory (`git rev-parse --git-path`; never tracked, never in the work tree). The
    re-apply runs right after a successful merge, before worktree cleanup, and removes the backup only
    when it succeeds.
  - **Exit message.** If the process ends while the backup still exists (a failed re-apply or restore),
    an exit handler prints its path, the `diff` command, and the never-overwrite rule below.
  - **Leftover backup refuses (`refuseOverLeftBackup`).** A later `merge` refuses, before changing
    anything, while that file exists: it may hold the only copy of the earlier merge's local tracker
    changes. Maestro never deletes or overwrites it.
  - **Never copy the backup over the tracker.** Both messages say so: the backup predates the merge, so a
    plain copy undoes tasks the merge already marked done. The user copies back by hand only the entries
    the tracker lacks or holds in an older state (in practice: tracker not done, backup done), then
    deletes the backup and asks again.
  - **Trap: two path bases.** Git output and refusals use repo paths (relative to the git top level,
    `diff.relative=false`); a project below the top level is converted only through `projectPrefixFor`.
    Joining a repo path onto the project directory checks a path that does not exist and passes.
  - **Limits:** other state-file conflicts still abort, and worktree tasks for a nested project (one below
    the git top level) are not handled.
- **Conflict:** the merge is aborted (`merge --abort`) so main is exactly as before, the worktree and
  branch stay, and the conflicting files are listed with how to resolve (merge the base into the
  branch inside the worktree, commit, ask again). The orchestrator never resolves one unasked.
- **Success:** `git worktree remove` (no `--force`), `git branch -d` (merged-only), and any session
  `worktree.json` pointer aimed at the removed path is deleted. `146`: it then calls `markMerged`
  (not for `freeform-<id>`), clearing the task's `unmerged` flag and printing the cascade summary;
  if that fails it adds a note naming `mark-merged <task>`.
- **Kept for a recorded worker (`238`).** `cleanUpTaskCheckout({ keepFor })`: while `activeWorkerOfTask` (epics.ts) finds an unfinished worker recorded for the task, `merge` and `mark-merged` keep the worktree and branch (and skip `restoreSessionsFrom` and the pointer drop) and note it, because the worker's ephemeral session log lives there until the manager's post-mortem. `maestro-epic.cjs finish-worker` removes them (`removeTaskCheckout`: no `--force`, a merged branch only). Refusals: `refuse(message, extra, workerPaths)` passes `workerPaths` only for a cause the worker fixes on its branch (uncommitted worktree paths, a conflict, a task not done); `mergeOutcomeNotifiesWorker` then lets `deliverMergeOutcome` message it, with the paths. Every other refusal (target checkout, lock, tracker, bookkeeping, ignored paths) is host-side: the worker hears nothing and the manager's output says so.
- **`mark-merged` (`210`).** Runs the same clean-up as `merge` (`cleanUpTaskCheckout`): `git worktree remove` (no `--force`), then `branch -d`. When the branch tip is not reachable from the default branch and a `--merged-as` sha or an open PR was given (squash or rebase), the branch is kept and the note prints `git branch -D <branch>` for you to run. A blocked worktree removal prints a `!` command for the host.
- **Verify after merge (`170`, `verify-command.ts`).** Once the merge lands, `merge` runs the verify
  command in the main checkout and prints one line: `VERIFY PASSED` (exit 0), `VERIFY FAILED (exit N)`
  (the command exits 1 and the merge stays in place), `VERIFY NOT CONFIGURED` (nothing ran; the
  result is unverified and never reported as passing), or `VERIFY SKIPPED` (`298`: the same code was
  recorded green by `tested`; see the landing sub-concept). The command is `verify_command` in
  `.claude/maestro.json`, else a `verify` then `test` script in `package.json` run through the lockfile's
  package manager (see `maestro-architecture`'s `step-gates.md`). The script never hardcodes a command.
- **`switch-back` (`170`).** `maestro-task-status.cjs switch-back` returns the main checkout to the
  default branch (`origin/HEAD`; unset, it refuses with the same `git remote set-head` commands). It refuses, changing nothing, while tracked changes remain (the user decides what to
  do with them). Before switching it checks that this process can write every path the switch rewrites
  (`unwritablePaths`), because the sandbox's read-only mounts would otherwise stop git halfway. Then:
  - `SANDBOX-BLOCKED` (a path is unwritable, nothing attempted) or `FAILED` (git refused, checkout
    unchanged): prints `! git -C <root> switch <default>` for the user to run. The orchestrator does not
    retry it.
  - `STOPPED PARTWAY` (HEAD moved and files were left half-switched): prints `! git -C <root> status`, and
    names `switch --discard-changes` as the user's own decision. It is never run from the session.
- **`done` notice (`170`).** When `done` marks a main-checkout task whose checkout is on a branch other
  than the default, it prints the commit-then-switch-back notice. `done` still succeeds (exit 0); the
  guard that refuses is `merge`.
- **The landing skill (`170`).** `maestro:land-the-task` (plugin `maestro` 0.15.0) is the one sequenced
  path through commit, rebase, version, regenerate, verify, report and the approval-gated merge. It calls
  these guarded commands rather than repeating their checks. It is an end skill, so it is not seeded for
  new projects.
- **Trap: the git helper trims its output** (`git()` in `maestro-task-status.cjs` returns `.trim()`ed
  text). A parser must not depend on leading whitespace: `git status --porcelain` loses the first
  column of its first line. `landing-guards.ts` reads `git diff --name-only -z` (NUL-separated) instead.
- **No pull-request mode, deliberately.** A PR needs a remote, a forge CLI and credentials the plugin
  cannot assume, and pushing is the one irreversible step; the branch is an ordinary local branch, so
  `git push -u origin task-NNN` plus the user's own PR flow works at any time before they ask for the
  merge. One local mechanism covers the in-use case; nothing is ever pushed.

## Worktree include (`265`)

Claude Code's `.worktreeinclude` lists git-ignored files a new worktree should get. `provisionWorktreeInclude`
(`worktree-footprint.ts`) copies them in. `maestro-task-status.cjs` calls it from `worker-worktree` (before the
commit grant is written) and from `worktree` and `freeform-check`. A Docker worker gets the same copy, because
the launcher runs `worker-worktree` inside the container at the mounted repo root.

**Supported subset:** the `.worktreeinclude` at the main checkout's root only. Git reads it itself
(`ls-files --exclude-from`), so gitignore syntax works: globs, `**`, anchored `/paths`, folders and `!` negation.
Not supported: a file anywhere below the root, and `info/exclude` or `core.excludesFile` rules inside it.

| Case | Result |
| --- | --- |
| Listed and git-ignored in the main checkout | copied |
| Listed and tracked | not copied (git already put it there), named as skipped |
| Listed but missing in the main checkout | not copied, named as skipped |
| `..` entry, or symlink pointing outside the repo | skipped, with the reason |
| Existing file in the worktree | not overwritten |
| `.claude/settings.local.json` | merged: keys the worktree lacks are added, its own keys are kept |
| `node_modules`, `.venv` | never copied |

Output names both lists: `copied N git-ignored path(s) listed in .worktreeinclude` and `paths NOT copied: <path> (<reason>)`.

- **Secrets land in the worktree.** A listed file, secrets included, is copied, so it is also in a Docker worker's mount.
- **A `!` line cannot re-include a file under a listed folder.** Git does not look inside an excluded folder, so list the file itself.

## Worktree footprint (`163`)

A fresh worktree holds only tracked files, so two things the main checkout has do not travel.
`worktree-footprint.ts` owns both. It names no tool, language or file type, takes the git runner as an
argument (the CLI spawns git) and imports only `fs`/`path`, so it rides in `maestro-session.cjs`.

**1. Ignored files that exist only in the worktree.** Git ignores them, so the commit does not carry
them, and removing the worktree deletes them. `ignoredOnlyInWorktree` lists the ignored paths of the
worktree that are absent from the main checkout. A wholly ignored directory collapses to one `dir/`
entry. Maestro's own `.claude/maestro_sessions`, `.claude/channels` and `.claude/maestro.json` are skipped. `331`: so are the OS junk files `.DS_Store`, `Thumbs.db` and `desktop.ini` (`OS_JUNK_FILES`, files only, exact case).

| Command | Behaviour |
| --- | --- |
| `done` (task or freeform) | Prints the list with the exits. Never refuses (Step 4 runs before the commit is offered). |
| `merge <task or freeform-id>` | Refuses (`REFUSED`), changing nothing, while the list is non-empty, unless `--accept-ignored` is passed. |

The notice offers three exits: commit them with `git add -f <path>` in the worktree (the user approves
the commit), delete them, or waive with `--accept-ignored`. `231`: a dependency folder (`node_modules` at any depth) is skipped by this check, since a host-side install puts one there and a commit never carries it. The waiver is the user's decision. The
orchestrator never passes `--accept-ignored`, never runs `git add -f`, and never deletes these itself.

- **Why compare with the main checkout, not verify a clean checkout.** A clean-checkout check would need
  a second checkout with installed dependencies, which an agent sandbox cannot install by default (the `311` opt-in covers only the worktree). That work is
  task 135's scope (the user runs installs). Comparing needs no build knowledge. The price: a path
  present in both checkouts counts as environment, and its content is not checked.
- **Over-detection, by design.** Generated output that exists only in the worktree (a build directory,
  a cache the worktree's run produced) is listed, and `merge` refuses until the user commits or waives it.
- **One direction only.** A path present in the main checkout and absent from the worktree is never
  listed. A deleted tracked file is an uncommitted change, which `merge` already refuses. A deleted
  ignored file is not checked, because `merge` never touches the main checkout's files.

**2. Git-excluded nested `.claude` directories.** A `.claude` directory below the repo root, excluded by
a `.gitignore` rule (`apps/web/.claude`, project skills), is absent from a new worktree.
`provisionExcludedDirs` copies each one into the same place at `worktree` and `freeform-check` (both
inside the shared `provisionWorktree`), and prints what it did.

- **A copy, never a symlink.** A `dir/` ignore rule does not match a symlink, so a link would show up as
  untracked.
- **The copy is checked.** `git status` in the worktree must not list anything under it as untracked.
  If it does (no ignore rule in the worktree covers it), the copy is removed again and printed as
  `NOT copied`, so nothing is left to clean by hand.
- Never overwrites content the worktree already has, and never touches the root `.claude`.
- The copies also exist in the main checkout, so point 1 never lists them. That is why they never make
  `merge` refuse.

## Ignored task file and runtime (`244`)

In an ignored-mode install `.claude/` is git-excluded: the task file cannot be committed, and a new
worktree has no `.claude/scripts`, skills or settings. `provisionIgnoredTask` (`worktree-footprint.ts`)
runs from `worker-worktree`'s `finishPrepare`, also on a re-run, and copies the task file (only when
`isIgnoredFile` holds) plus the ignored runtime entries (`SESSION_RUNTIME_ENTRIES`: scripts, skills,
agents, commands, rules, hooks, handoffs, reports, output-styles, `settings.json`, `CLAUDE.md`).

- **Never copied:** the queue, epics, channels and session state (read from the main checkout), any
  `node_modules` or `.venv`, secret dot-env files (templates still copy), and `agent-forks.json` and
  `concept-skills.json` (no worker session reads them; reasons in `provisionIgnoredTask`'s doc comment).
- **Never overwritten:** content the worktree already has is kept.
- **Links (`222`, `worktreeLinkText`):** a link that would resolve into the main checkout is re-pointed at
  the same place inside the worktree, keeping absolute or relative form. The target is never copied. When
  the re-pointed target is missing in the worktree, the link stays inside it and is reported `NOT copied`.
  A link to a path outside the repository is kept as is.
- **Failure:** a task file that cannot be copied prints `NOT ready` and leaves the worktree in place; do
  not launch. `git ls-files` failing prints `NOT ready` too.
- **Re-runs:** every run checks every listed runtime entry, including ones already in the worktree, so a
  dangling link prints `NOT copied` on each run until its cause is gone, and `ready` is never printed
  without it. A link an earlier prepare copied as is is re-pointed on the next run (top-level runtime
  entries only).
- **Known limits:** a project folder below the git top level is out of scope. A `.claude` folder nested
  in the worktree that already exists is skipped, so an absolute link an earlier prepare copied inside it
  is not repaired.
- **Copies are never refreshed.** Later edits to the main checkout's `.claude` files do not reach an
  existing worktree; edits made in the worktree are lost with it.
- `ready` marks such a task `copiesIgnoredTask` (only when given a git runner) and says the prepare step
  copies it.

## Landing cleanup (`282`)

What `maestro-task-status.cjs` removes when a task lands, and what it refuses.

| Step | Where | Rule |
| --- | --- | --- |
| Config lock check | `configLockGate` (`388`), only where the run writes `.git/config`: `worktree` recording an upstream (on the host, from a remote-tracking start point, or `branch.autoSetupMerge` always or inherit), `merge` and `mark-merged` deleting a branch that has a `branch.<name>.*` section (not while a worker is still recorded: its branch is kept). `sync` and a Docker worker's merge never write it, so never stop | A `.git/config.lock` that is an empty, read-only regular file (`configLockPlaceholder`) is looked at again every 500 ms for 10 s (`MAESTRO_CONFIG_LOCK_WAIT_MS`, at most 60 s). Still there: exit 1, the message naming a running sandboxed command first (a manager's Monitor watch; any `bwrap` process whose command line names the file), `! rm -f <path>` last. The script never deletes it. A non-empty or writable file, a device, or no file passes. Measured with git 2.47 (`388`): `worktree add` with no upstream, `worktree remove`, `stash push`/`pop`, `commit`, `merge` and `update-ref` succeed with the placeholder present; `branch --track`, `remote add` fail; `branch -d` exits 0 but leaves the section. |
| Ignored files | `deleteIgnoredFiles`, in `cleanUpTaskCheckout` before `git worktree remove` | Runs only when `git status --porcelain` is empty in the task worktree, then `git clean -ffdXq` there. Never the main checkout. A dirty worktree is left untouched and the removal refuses it as before. A failed clean is a note, not a stop. |
| Container `node_modules` | `recordWorkerModulesTask` at prepare, `removeLandedTaskModules` after a clean-up | The worker's modules folder holds `.maestro-task` (the task's file name). After the task's worktree is gone, every folder marked with that task is removed through `removeWorkerModules`. A worker still recorded for the task keeps its folders for `finish-worker`. |
| Dropped record | `removeWorker` (`epics.ts`) | Removing a Docker worker's record also removes its modules folder, since `finish-worker` can no longer name it. |

Trap: a modules folder made before `282` has no mark, so landing never finds it. Only `finish-worker` or a manual removal reaches it.

## Linux worker commit: `advance-branch` (`218`)

Under the Linux sandbox (bubblewrap) a host worker cannot commit on its own task branch, because the branch
ref cannot be updated. The error depends on the layout; a detached-HEAD commit works in both:

| Layout | Why the ref update fails | Error |
| --- | --- | --- |
| The common `.git` is writable and the granted `refs/heads/task-NNN` is its own bind mount. This is what a live Claude Code session gets (`293`, probe 291 round 3, plugin 0.16.52) | git creates the lock but cannot rename it over a mount point (`Device or resource busy`) | `fatal: couldn't set 'refs/heads/task-NNN'` |
| `refs/heads/` is read-only (only the grant's own paths are bound; bubblewrap 0.11.1, git 2.53.0) | bubblewrap skips a bind for a path missing at sandbox start, so the `.lock` grant is absent and git cannot create the lock. Hits an existing, a new and a packed-only branch alike | `Unable to create '…/refs/heads/task-NNN.lock': Read-only file system` |

Only the second layout refuses `update-ref main`: in the first, the sandbox does not protect main's ref.
The ref-file grant is what makes the mount busy in the first layout. It stays, because macOS needs it; that a
plain commit works on Linux without it is inferred, not tested live. macOS was not probed.

Worker sequence:

1. `git commit`.
2. When it fails because the branch ref cannot be updated (either error above, or another message saying the same): `git switch --detach` and the same commit in one call.
3. The excluded command, as its own Bash call: `node <installed plugin>/scripts/maestro-advance-branch.cjs --task NNN --worktree <realpath wt>`.

The helper moves only the worktree's own `refs/heads/task-NNN` to the detached HEAD, fast-forward only,
by compare-and-swap `update-ref --no-deref`. It creates the branch when missing, then re-attaches HEAD.
It is a separate script in the plugin's `scripts/`, never run from the worktree.

- **Identity is the exact command text only:** `--task NNN --worktree <absolute real path>`, nothing else. Any other or extra argument is refused. Never cwd or environment.
- **Never follows `<wt>/.git`.** It finds the one admin folder under `<repo>/.git/worktrees/` whose `gitdir` back-pointer is `<realpath wt>/.git` and whose commondir is `<repo>/.git`. It only compares the `.git` file with that folder. Every git call passes an explicit `--git-dir`/`--work-tree`, with `core.hooksPath=/dev/null` and `core.fsmonitor=false`, and every `GIT_*` variable dropped.
- **Reflog and identity are fixed.** The reflog message is `maestro advance-branch` with a fixed identity; nothing the worker wrote reaches git.
- **Refuses:** a non-fast-forward, HEAD on another branch, a ref, log or HEAD that is a symlink or not a regular file, a worktree not named `<repo>-task-NNN` for that task, a repointed `.git`.
- **HEAD is re-attached by its own lock.** It creates `HEAD.lock` with `O_EXCL`, writes `ref: refs/heads/task-NNN`, and renames it over `HEAD`, so a symlink at HEAD is replaced, never followed.

**The grant.** `worker-worktree` writes these into the worktree's gitignored `settings.local.json` on every
platform. Only the need for them is Linux-specific:

- `sandbox.excludedCommands`: the exact command above, with the installed helper's absolute path and the worktree's real path. It is deliberately not in `maestro-sandbox-allow`'s EXCLUDED list, because a relative entry could run a planted script.
- **Written only when safe (`advanceHelperFor`).** No grant if the plugin with the helper is not installed (`installed_plugins.json`, the install for this project first). None either if a folder the worker can write holds the helper. Those folders are the worktree, its parent, `TMPDIR` and `/tmp/claude`, and every `allowWrite` and `additionalDirectories` in the user (`~/.claude` and `CLAUDE_CONFIG_DIR`), project, local and managed settings (`managed-settings.json` and every `managed-settings.d/*.json`). Otherwise prepare prints `advance-branch NOT granted` and fails closed.
- `sandbox.filesystem.denyWrite`: `<wt>/.claude/scripts` and `<wt>/.git`. A second layer only; the helper no longer lives there.
- `permissions.deny`: `Edit(/.claude/scripts/**)`. Also a second layer.
- The existing ref, lock and reflog grants are kept, so macOS behaviour is unchanged. None of these is a boundary: Claude Code grants the whole shared `.git` with no entry, and merges main's `settings.local.json` into the session (`guard-design`'s probe record). The `denyWrite` and `Edit` entries are second layers for the helper only.

**Why the helper lives in the installed plugin (`218`).** The helper runs outside the sandbox, so anything a
sandboxed worker can write is untrusted input to it. A host probe showed a worker can rename `<wt>/.claude`
(or any writable ancestor), plant its own script at the excluded path and have it run outside the sandbox.
A read-only bind does not stop that rename. So the excluded command names a file where no worker can write or
rename at any level. Identity still comes only from the command text, and the admin folder only from its back-pointer.

**A plugin update changes the path** (the version is in it). The command then fails to start, and nothing
runs until prepare is re-run.

**Limits (not fixed):**

- Nothing is granted until a plugin with the helper is installed (0.16.51).
- Writable folders are read at prepare time only, from settings files. `--add-dir` or `/add-dir` at launch or mid-session is not detected.
- Prepare reads main's local settings once, when it seeds the worktree file. Claude Code merges that file into the session at start, so a grant added to it later is open to the worker (inferred from the probe's write list; not tested).
- A rebase inside the sandbox still cannot move the branch, because the helper is fast-forward only.
- An env-prefixed command (for example `NODE_OPTIONS=… node …`) is not excluded. Exact-match exclusion is Claude Code's behaviour as expected; it was not live-probed.
- Untested: a `managed-settings.d` drop-in, and a symlink swapped in after the checks. On macOS the swapped reflog can take at most one fixed reflog line.
- Root resolution of the `Edit(/.claude/scripts/**)` deny is unverified.
- macOS is reasoned, not run live (Seatbelt path rules match paths that do not exist yet).

**Prepare under the sandbox (`310`).** `worker-worktree <task>` is sandbox-excluded (`node .claude/scripts/maestro-task-status.cjs worker-worktree *`, run alone in the call), so it runs unsandboxed and must refuse what a worker could have planted in an existing worktree:

- **No write follows a link out of the worktree.** Every write, copy, removal and folder creation inside the worktree goes through the no-follow primitives in `worktree-footprint.ts` (`writeFileNoFollow`, `copyFileNoFollow`, `copyTreeNoFollow`, `removeNoFollow`, `mkdirNoFollow`, `symlinkNoFollow`). Each confirms its folder by descriptor and acts through `/proc/self/fd` (macOS has no `/proc`: see `guard-design`'s accepted limits). A file opens without `O_TRUNC` and must be regular with one link; copies use `O_EXCL`. A refusal names the path, reports NOT ready and leaves the target unchanged. This covers the config copy, the ignored-task and excluded-folder provisioning, the `.worktreeinclude` copies and removals, and the commit grant's `settings.local.json`.
- **Git paths come from the main checkout.** `worktreeAdminFor` finds the admin folder under `<main>/.git/worktrees/` by its `gitdir` back-pointer, never from the worktree's `.git` file or a git call inside the worktree. A `.git` naming anything else is refused with the `git worktree repair` hint. `maestro-advance-branch.cjs` keeps its own copy of this resolution on purpose: the excluded helper must be self-contained (`guard-design`, row 7).
- **No code from the worktree runs.** `worktreeGitRunner` passes `--git-dir`/`--work-tree`, `core.hooksPath=/dev/null` and `core.fsmonitor=false`, and strips `GIT_DIR`, `GIT_WORK_TREE`, `GIT_COMMON_DIR`, `GIT_INDEX_FILE` and `GIT_OBJECT_DIRECTORY`.
- **No install.** Prepare never runs one. Relative-path caveat, `289` and the `git worktree add` hook scope: `sandbox.md`, "Relative entries and what `worker-worktree *` covers".
- **Re-run hint.** The SANDBOX-BLOCKED message prints the relative command `ready` prints (`prepareRerunCommand`), so it matches the exclusion.