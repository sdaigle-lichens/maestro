# A sandboxed manager can finish a Docker worker and prune its images in its own session

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today a sandboxed epic manager cannot clean up after a finished Docker worker (note n026 from manager-sidebar). `finish-worker` fails with EPERM because the project's workers cache folder (~/.cache/maestro/workers/<project>-<hash8>) is granted in sandbox.filesystem.allowWrite but not allowRead (the home folder is read-denied, and a recursive delete must read the tree). Once that is fixed it would fail next on the worker's container-only modules folder (~/.cache/maestro/worker-modules/<project>-<hash8>/<worker>, task 216), which finish-worker also deletes and which no entry grants at all. A real (not dry-run) `prune` fails because the per-project worker-image lock (task 181) lives in ~/.config/maestro/locks, which no sandbox entry allows.

Fix:
1. Install (both the desktop app's installer and the plugin's maestro-install.js, which stay in parity) writes both folders, the workers cache folder and the worker-modules project folder, into sandbox.filesystem.allowRead as well as allowWrite. Uninstall (both implementations) removes exactly those entries from both lists and nothing a user added, dropping only the objects it emptied. `/maestro-update` runs maestro-install.js (maestro-update/SKILL.md:73), so the installer change brings the new entries to already-installed projects; no separate update path. The entries must not fight with the entries maestro-sandbox-allow manages in allowRead.
2. The worker-image lock moves to <home>/.cache/maestro/workers/<project>-<hash8>/.locks/. The <project>-<hash8> segment is built by the same helper workerTranscriptDir uses (factor it out if needed), never a fourth hand-built copy; the leading dot means no worker folder can ever have that name (worker names are sanitised so they never start with a dot). The lock stays outside every container mount (workers mount only their own <project>-<hash8>/<worker> folder) and nothing is written under ~/.config/maestro, where the keys and approvals stay protected. A lock left in the old location by an older running plugin no longer serialises against the new one during the upgrade: accepted, state it in the docs.
3. Code and tests, the plugin patch bump, regenerated plugin libs, the .claude/scripts mirrors refreshed and the parity test, plus documentation: the maestro-manager skill's claim that a project installed since 248 runs finish-worker and prune in its own session (now true), maestro-install's sandbox reference ('The workers cache entry'), maestro-install/SKILL.md:189 and maestro-update/SKILL.md:83 (both describe the entry as allowWrite only), the lock comments in worker-lock.ts and the launcher, and the task-queue epics and maestro-architecture skills where they describe these paths.

## Acceptance criteria

- [ ] A unit test with a fake home shows finish-worker for a Docker worker and a real-mode (not dry-run) prune lock touch only paths under the entries install grants for read and write.
- [ ] A test shows both installers write the read and the write entry for the workers cache folder and the worker-modules project folder, both uninstallers remove exactly those, and a user's own allowRead/allowWrite entries survive; the app and plugin entry lists stay in parity.
- [ ] A test shows two prunes, or a build and a prune, of one project still serialise on the new lock, and asserts the lock directory lies under the folder workersCacheAllowEntries names and outside every worker mount.
- [ ] Host check left to the user after merge: from a sandboxed manager session in a project updated with /maestro-update, `finish-worker <slug> <worker>` on a finished Docker worker and a real `prune` both succeed. The done report gives the exact commands, and this criterion stays open until the user confirms it.

## Touched surfaces

- apps/maestro/src/core/install.ts, uninstall.ts (allowRead add/remove, entry list)
- plugins/maestro/scripts/maestro-install.js, maestro-uninstall.js (hand-written twins)
- apps/maestro/src/core/worker-lock.ts, worker-runtime.ts (shared project-folder helper)
- plugins/maestro/scripts/maestro-worker-runtime.cjs (lock comments)
- generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- maestro-manager, maestro-install (SKILL.md and references/sandbox.md), maestro-update skills; task-queue and maestro-architecture skills
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with every open plugin task (version, libs): whoever merges second rebases; worker-runtime.ts and the launcher overlap 217 and 256, finish-worker overlaps 238 and 259: whoever merges second rebases

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q008 (2026-12-08T16:53:23.371Z)

Question:

> Task 271 plugin changes are complete (all steps incl. review done; full verify green except the two parity mirror tests that only need the host refresh). Please have the user run on the host, once, exactly:
>
> ! pnpm --dir /home/superadmin/gits/maestro-task-271 refresh:runtime
>
> I will then re-run the parity test and the full verification and only then send the commit request. Please tell me when it has run.

Answer:

> The user ran pnpm refresh:runtime in the maestro-task-271 worktree on the host. Re-run the parity test and the full verification, then send the commit request. This is the manager relaying that the step ran, never the user's approval of anything.
