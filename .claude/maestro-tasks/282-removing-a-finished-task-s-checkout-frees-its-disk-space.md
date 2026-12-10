# Removing a finished task's checkout frees its disk space

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In a Rust project, finished tasks left orphan worktree folders each holding a 20-35 GB target/ directory, plus per-worker container node_modules and old worker images, which filled a 460 GB disk and stopped Docker after about five workers in a day.

Wanted: (1) When a task's checkout is cleaned up after landing, first check the worktree has no tracked or untracked changes left (the same check git worktree remove makes), then delete all its git-ignored files, then remove the worktree. A removal that then fails half-way (for example the sandbox refusing .git/worktrees) leaves almost nothing on disk. A worktree that fails the check is left untouched, ignored files included, with the existing note. (2) After a successful worker image rebuild, run this project's existing image prune automatically (superseded images and stopped containers only; never an image a running container uses). It does not prune the build cache, which is shared by every project on the machine; the rebuild output names the prune --build-cache command instead. (3) A finished Docker worker's container node_modules folder (~/.cache/maestro/worker-modules/<project>/<worker>) is already removed by finish-worker. Find out why it stayed behind in the reported run (assumed, unverified: finish-worker was never run for those workers, or the task landed through a path that does not reach it) and fix that path without adding a second, competing deletion; record the finding in the done report.

Includes code in the task-status script and the worker runtime, tests, the plugin version bump (patch), regenerated libs, refresh:runtime mirrors, the parity test, and docs describing landing cleanup and image pruning.

## Acceptance criteria

- [ ] Cleaning up a landed task's checkout deletes its ignored files before git worktree remove, only after confirming no tracked or untracked changes remain; a worktree with changes is left untouched (tests)
- [ ] A successful worker image rebuild runs the project's image prune automatically, never touches the shared build cache, and names the build-cache prune command in its output (tests)
- [ ] Why worker-modules stayed behind is found and recorded, and that path now removes it through the existing removal (tests)
- [ ] A leftover `.git/config.lock` (a regular, empty, read-only file) is detected by `merge`, `mark-merged`, `worktree` and `sync` before any git step that would fail on it: the command names the file, says it is most likely a sandbox placeholder left on disk and prints the exact `rm -f <path>` command for the user, and never deletes it itself. A non-empty or writable lock, or a `/dev/null` placeholder seen only inside a sandboxed command, is not reported this way (tests)
- [ ] The full suite is green; plugin version bumped (patch), libs regenerated, refresh:runtime run, the parity test passes, and the docs describing landing cleanup and image pruning are updated

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs (cleanUpTaskCheckout)
- apps/maestro/src/core/worker-runtime.ts, worker-prune.ts, epics.ts (finishWorker) as needed, and their plugin-entries bundles; plugins/maestro/scripts/maestro-worker-runtime.cjs
- tests under apps/maestro/test
- plugins/maestro/.claude-plugin/plugin.json (version); generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- .claude/skills/task-queue (landing) and .claude/skills/maestro-architecture docs
- parallel OK with 212 (also edits maestro-task-status.cjs) and with the registration task in this batch: whoever merges second rebases, runs pnpm refresh:runtime and takes the next patch version

## Manager direction

- Added 2026-12-10 by the containerized-workers manager, the user's decision: (4) the leftover `.git/config.lock` check above. Seen twice on 2026-12-10 in the main checkout (created 13:58 and 15:05 local, both empty and read-only, mounted by no worker container, created by nothing in the launcher's source); while it exists every host git command that writes `.git/config` fails with "could not lock config file" (the user's `git branch -D` hit it). Assumed, unverified: a Claude Code sandbox placeholder left on disk by some session. Aim: detect and explain it where landing already stops, with the exact command for the user; never delete it automatically, since a real git lock looks the same for a moment. Finding which session creates it is out of scope; record any evidence in the done report. Same script (`maestro-task-status.cjs`) as point (1), so it shares the surface, version bump and docs.

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q028 (2026-12-10T21:28:46.884Z)

Question:

> # Question: host refresh:runtime for task 282
>
> The plugin changes for 282 are complete (docs by @scribe come later and touch no mirrored file). Three tests are red only because the .claude/scripts mirrors are stale, and @test must verify a full green suite.
>
> Please have the user run on the host, exactly:
>
> `! pnpm --dir /home/superadmin/gits/maestro-task-282 refresh:runtime`
>
> I will wait until it is said to have run, then re-run parity.test.ts and the full suite, and only then continue to @test.
>
> Note: the plugin version is bumped to 0.16.50 on this branch; the manager's evidence for point 4 (third .git/config.lock, 15:30:56) is kept for the done report.

Answer:

> The user ran `pnpm --dir /home/superadmin/gits/maestro-task-282 refresh:runtime` on the host (2026-12-10). Mirrors and .claude/maestro.json in the task worktree were updated; re-run parity and the full suite (done, see r186).
