# Each full test run records how long it took and how much RAM and CPU it used

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

When a full test run that goes through this repository's test queue script (task 295) ends, the script adds one line to a shared, git-ignored log in the main checkout, so host sessions, linked worktrees and Docker workers all write to the same place. A small `just` command reads that log and shows the typical and highest values. Nothing changes in how or when runs start, wait, are refused or exit. This is code plus tests, a root justfile recipe and developer docs.

Why: the user wants to know whether the machine or Docker has room for more than one full run at a time. This task only measures. Two later steps, not written yet, depend on its figures: one queue shared by all projects, then starting a run only when its recorded needs fit.

Decisions already made:

- Measuring starts when the command starts, not while the run waits for its turn. The waiting time is recorded separately.
- CPU covers every process the run started and waited for, including short-lived ones. Peak RAM is the highest sampled total of the run's process tree, measured the same way on the host and in Docker. A container-wide figure (the cgroup's `memory.peak`) also counts the Claude session and file cache, and is a peak since the container started, so it may only be an extra, labelled field and never the peak RAM itself.
- RAM and CPU are measured on Linux only, which includes Docker containers on a Mac. A macOS host records the duration and marks RAM and CPU unknown. The user will open a separate task for macOS hosts if they want it.
- Every run that goes through the script is recorded when the log is usable, including one that was not queued (`MAESTRO_VERIFY_SLOTS=0`, an unusable queue folder) or that may have overlapped another (more than one slot, a lost turn). Each line says whether the run was queued alone. With `MAESTRO_VERIFY_SLOTS=0` the script still never touches the queue folder, as 295 promises: the log is a separate file beside that folder, not inside it.
- A run counts as normal only when it succeeded, was queued alone, and the maestro package's `test` task really ran. Type-check cache hits don't matter. A command that doesn't use Turborepo counts as not cached.

Assumed, unverified:

- How to sample the process tree's RAM at a low cost. Resident memory (RSS) counts shared pages several times; proportional memory (PSS) is more accurate but may cost more to read. CPU could come from the reaped children's totals (`cutime`/`cstime` in `/proc/self/stat`). Try these and report what was chosen and why.
- Turborepo's JSON run summary (`TURBO_RUN_SUMMARY`) as the source that says whether `test` was replayed from cache. The variable is documented in the installed turbo package; its per-task cache fields were not checked.

Out of scope: other projects, disk use (noisy, and no sign that it is the limit), macOS hosts' RAM and CPU, and any decision based on the figures.

## Acceptance criteria

- [ ] Each line holds: checkout, command, host or Docker, start, time spent waiting, duration, exit code, peak RAM, average cores, whether the run was queued alone, and its cache result; plus total RAM, available RAM, total cores and load average at the start
- [ ] CPU covers every process the run started and waited for; peak RAM is the highest sampled total of the run's process tree, measured the same way on the host and in Docker
- [ ] The docs give the sampling interval, say that shorter RAM peaks can be missed, and say that in Docker the totals at the start describe the Docker machine, not the host
- [ ] A value that can't be measured is recorded as unknown, never as 0; on a macOS host, RAM and CPU are unknown and the duration is still recorded
- [ ] The summary counts only successful runs that were queued alone and in which the maestro package's `test` task really ran; cached, failed, interrupted and possibly overlapping runs stay in the log, marked, and are left out of the summary
- [ ] When the cache result can't be read, the run is marked "cache unknown" and left out of the summary; reading the cache result changes nothing in the command's visible output and leaves nothing in git status
- [ ] The `just` command groups the figures by environment (host or Docker) and by command, and shows the typical and highest duration, RAM and cores with the number of valid runs in each group
- [ ] A measuring or writing failure never changes the run's result, nor delays its heartbeat or the release of its turn; the measuring overhead is measured and reported
- [ ] The log has a size limit, refuses symbolic links, survives two runs finishing at the same moment, and its content is treated as untrusted, because workers can write to it
- [ ] The tests run in a throwaway repository and never touch the real log; 295's existing queue tests still pass
- [ ] The done report gives figures from one small real command and the exact steps of a host check: one uncached full run on the host and one in a Docker worker, both visible in the summary. The worker adds the figures of its own environment from its landing run

## Touched surfaces

- scripts/with-verify-slot.mjs (a developer-only module beside it is fine)
- apps/maestro/test/core/verify-slot.test.ts (or a new test file beside it)
- justfile (root: the new summary recipe)
- apps/maestro/.claude/skills/test-maestro/references/hook-script-tests.md
- No file under plugins/: no plugin release or version bump
- 298: parallel OK, no shared files found; it reduces how often full runs happen, so history builds up slowly

## Blocked by

- `295-full-test-runs-take-turns-across-the-host-and-every-worker-container.md`
