# A host worker can write only to its own worktree and Maestro's shared records

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

When Maestro prepares a host worker's worktree (`maestro-task-status.cjs worker-worktree`), the worker inherits the main checkout's local settings: broad folders the user granted to their own sessions (in this repository `~/gits`), herdr access (its socket and the all-unix-sockets switch), Maestro's worker caches, and every command that runs outside the sandbox. So a host worker can write the main checkout, its git data and other repositories, or run code it just wrote with the user's full access. Found by worker 218 (report r193). Make the prepare command give a host worker a narrow set instead.

**Step 0, before any code: a host probe.** Nothing yet proves that dropping `~/gits` is what stops a worker moving main (assumed, unverified: Claude Code's sandbox may itself allow writes to the shared `.git` from a linked worktree; and 218's commit flow was never proven without the broad folder). The epic's manager prepares the probe and the user runs it on the host with the final narrow list (no package store, no inherited exclusions). It tries: writing main's branch ref, hooks and a source file; reading main from the shell and from the file tools; one claim, one report, one channel hand-off (and, added 2026-12-11 from 292's plan review: is the lane file under the main checkout's `.claude/channels/<scope>/`, stamped with its run_id, and consumed by the receiver, or did stamping, the payload check or retirement look in the worktree's `.claude/channels`? A failure there is a separate bug from `204`, reported to the manager for its own ticket, not fixed here), one commit; whether an `Edit(...)` allow rule reaches the sandbox's writable paths; and whether the unix-socket switch is needed by the tests. If the result is not in this file's Manager direction, ask the manager for it and do not start coding. If it contradicts the plan below, report that first.

**What a host worker gets.** Write access to its worktree, 218's commit grant, temp folders and Maestro's shared records in the main checkout; read-only access to the main checkout for both shell and file tools; and, outside the sandbox, only Maestro's own commands (218's helper and Maestro's existing entries). Start the shared-records list from the one task 256 establishes, check it against a host worker's own writes in the probe (the session pointer in main's `maestro_sessions`, temp or lock files beside a record), and record any difference. `Edit` and `Write` allow rules count as write grants: keep the ones the shared records need (the channels rule). Prefer not granting over adding write denies on main's git files: a deny on a missing path leaves a placeholder on disk (this epic's `.git/config.lock` problem), and a deny on all of `.git` would override the commit grant.

**Narrow once, at the end of prepare,** after both the `.worktreeinclude` copy and the seeding from main's settings, so ordinary (non-worker) worktrees keep what they get today. A re-run rebuilds the writable folders and the excluded commands from the allowed set, which also fixes a worktree prepared earlier; a dropped entry, hand-added ones included, is named in the output. This replaces today's tested rule that hand-added and inherited entries survive a re-run, so those tests change.

**A new project setting in `.claude/maestro.json`** lists extra folders a host worker may write (for example the package store, `~/` paths allowed). Folders only, never commands. It is read from the main checkout only, because the worker can edit its worktree's copy, and it refuses an entry that contains the main checkout, its `.git` or the worktrees' parent, or a herdr socket.

**Other settings sources.** Settings lists merge, so user-wide, managed or the project's shared settings can still grant what was dropped. Broad folder, herdr or unix-socket grants there make prepare fail and name the file and entry. Excluded commands there only produce a warning naming them.

**Unchanged:** the user's settings files are never written; the manager's and the user's own sessions and Docker workers stay as they are. The Docker launcher runs this same prepare command inside a container, so there the result must be unchanged and the new refusal must never fire.

**Limits to document:** Maestro's own relative excluded commands keep their known weakness until 289; a package store listed in the setting is a writable path into files main's `node_modules` may hardlink; a host worker in a project using `land-the-task-with-pr` hands the push and pull request steps to the user; other repositories are unreadable to a host worker unless already listed as readable.

This is a change to plugin source code and its messages, the config model, tests, published skill docs, developer docs, regenerated libs and mirrors, and a patch bump of the maestro plugin.

## Acceptance criteria

- [ ] The host probe's result is recorded in this task file before any code is written
- [ ] Tests: after prepare, a host worktree's settings carry no inherited folder containing the main checkout, its git data or the worktrees' parent, no herdr or all-unix-sockets grant, no worker caches, and no excluded command except Maestro's own; a re-run on an earlier worktree gives the same result and names what it dropped
- [ ] Tests: the writable folders are exactly the worktree, 218's commit grant, temp folders, Maestro's shared records and the new setting's folders; the setting is read from the main checkout only, accepts `~/` paths, and refuses unsafe folders
- [ ] A host worker can still read the main checkout, claim its task, report, hand work between agents through channels and commit on its task branch
- [ ] A host worker cannot change main's files, branch or hooks; the docs say Maestro's own excluded commands remain a known weakness until 289
- [ ] Tests: a broad folder, herdr or unix-socket grant in user-wide, managed or shared project settings makes prepare fail naming the file and entry; an excluded command there only produces a warning naming it; `Edit`/`Write` allow rules count as write grants in both
- [ ] Tests: inside a container the prepare result is unchanged and the new refusal never fires; an ordinary worktree is unchanged; no settings file outside the worktree is written
- [ ] The done report gives the user exact steps for one real host worker check after the change: criteria 4 and 5, plus `just verify` in that worker
- [ ] Full suite green; maestro plugin patch bump, libs regenerated, `pnpm refresh:runtime` run by the user, parity test passes; the sandbox reference, maestro-manager and task-queue skills and the listed limits are documented

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs (worktreeGrantFor, writeWorktreeGrant, workerWritableRoots, finishPrepare) and its .claude/scripts mirror
- apps/maestro/src/core/worktree-write-guard.ts or wherever 256 puts its shared-records list (SHARED_WRITABLE_DIRS in worker-runtime.ts): 256 owns the list, this task reuses it
- .claude/maestro.json config model (the new folders setting: types, validation)
- apps/maestro/test/core/worker-worktree-204.test.ts and new prepare tests
- plugins/maestro/skills/maestro-install/references/sandbox.md, plugins/maestro/skills/maestro-manager/SKILL.md, .claude/skills/{task-queue,maestro-architecture,maestro-config-model,guard-design}
- plugins/maestro/.claude-plugin/plugin.json (version, patch); plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- Order (user, 2026-12-11): 256, this task, 288, 289, 290, with 222 after this task. 222 edits the same prepare path and rebases onto this task; 289 changes the same settings copy (drops retired excluded entries) and rebases onto this task; 284 and 288 also edit maestro-task-status.cjs: whoever merges later rebases, rebuilds and re-bumps

## Blocked by

- `256-a-docker-worker-cannot-write-into-the-main-checkout-except-its-shared-records-and-its-scribe-stamp-lands-in-its-own-worktree.md`
