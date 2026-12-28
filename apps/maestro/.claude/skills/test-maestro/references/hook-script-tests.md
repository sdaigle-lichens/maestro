# The other harness: `test/core/` tests that drive the installed hooks

Most of `apps/maestro/test/core/` is ordinary vitest against `src/core`, but a few files
(`per-session-state.test.ts`, `install.test.ts`, `uninstall.test.ts`) `spawnSync` the **real scripts
the installer copies into a temp project** — `<root>/.claude/scripts/<hook>.cjs`, fed the JSON
payload Claude Code would send on stdin — so nothing about the runtime is mocked. No window, no CDP;
the fixture-root rules in `SKILL.md` don't apply, because these projects are made and destroyed
under `os.tmpdir()`.

Four conventions keep them honest, and all four keep a test off **the developer's real
machine**:

- **Pin `HOME` at the test's own tmp dir** in every spawned hook's env. A hook reads `~/.claude`
  sqlite stores; an unpinned `HOME` reads (and can write) the developer's real ones.
- **Pass `REPORTS_DB` / `PROJECT_TAGS_DB` / `HANDOFFS_DB` to every `installRuntime()` call**, for
  the same reason on the install side.
- **Pin or delete `CLAUDE_CODE_SESSION_ID` — never inherit it.** This is the sharp one, and it only
  exists since `064`.
- **Delete `CLAUDE_PROJECT_DIR` when a hook finds its project by walking up from `cwd` (`185`).** A
  test run inside a Claude Code session can export it, and then the walk's result depends on the
  environment the test happens to run in.

**Running the unit project from a task worktree (`185`).** `node_modules/.bin/vitest` is a shell shim
that fails under `node`, so run the entry point directly:
`node <worktree>/apps/maestro/node_modules/vitest/vitest.mjs run --root <worktree>/apps/maestro --project unit`.

Since `082` two things enforce this for you: `test/setup-isolation.ts` (a vitest `setupFiles`
entry) points `HOME`/`USERPROFILE` at a temp dir and deletes `CLAUDE_CODE_SESSION_ID` before any
module computes an `os.homedir()` default, and `test/helpers/env.ts`'s `pinnedEnv(home, extra)`
builds a spawned process's env the same way. Use `pinnedEnv` rather than spreading `process.env`.
`220`: `pinnedEnv` also deletes `CLAUDE_CODE_CHILD_SESSION`, `CLAUDE_PROJECT_DIR` and every `MAESTRO_WORKER_*`
unless the test passes them in `extra`, and `MAESTRO_APPROVALS_DIR` (`329`: a Docker worker sets it, so an inherited one moved the guards' approvals folder out of the test's HOME), and sets a fixed git identity (`TEST_GIT_IDENTITY`) so commits do not
read the host's `GIT_AUTHOR_*`/`GIT_COMMITTER_*`. `setup-isolation.ts` clears the same variables from `process.env`.
Without the setup file, the first-install seed in `installRuntime` read the developer's real
`~/.claude` and 24 install/uninstall/discovery tests failed in the sandbox.

**`pnpm verify` inside the Claude Code sandbox runs 0 tests** (`113`): every suite dies at import
on `ENOENT mkdir /tmp/<rand>/ssr`. Turbo's strict env mode strips `TMPDIR`, so vite falls back to
`/tmp`, which the sandbox denies. Run `TURBO_ENV_MODE=loose pnpm verify`, or
`pnpm --filter maestro test` directly; both pass `TMPDIR` through.
`220`: the commit tests no longer depend on the host's `GIT_*` variables (see the pinned identity above).
**Unverified:** the cause of `pnpm test` (turbo) hanging inside a Docker worker's container is not named yet. `scripts/with-verify-slot.mjs`
sets `TURBO_DAEMON=false`, `TURBO_UI=false`, `TURBO_TELEMETRY_DISABLED=1`, `TURBO_NO_UPDATE_NOTIFIER=1` and `DO_NOT_TRACK=1`
when `MAESTRO_WORKER_RUNTIME=docker`, as a precaution only; it is not a confirmed fix.

**A fixture whose code under test commits by itself needs a repo-local identity (`318`).** `pinnedEnv`
covers spawned processes only. A repo the test `git init`s, where the merge or landing code commits,
sets `user.name` and `user.email` with `git config` in that repo, so every worktree of it shares the
identity with no global one. `landing-212.test.ts` does this.

**Tests that must also pass in a Docker worker (`322`).** The container differs from the host in four ways: `/bin/sh` is dash, so a test that spawns `$'...'` or other bash-only syntax sets `shell: "/bin/bash"`; there is no `zsh`, so a test of the zsh expander must seed its absence with `setExpanderPaths` (`approval-guard.ts`); there is no account-name git identity, so a fixture that commits sets its own `user.name` and `user.email`; and `/.dockerenv` exists, so a test of the verify slot's container path sets `MAESTRO_VERIFY_TEST_DOCKERENV` (test-only, read by `scripts/with-verify-slot.mjs`) rather than relying on the file.

**A difference that only the macOS sandbox causes gets a skip that probes the condition (`318`).** Inside
the sandbox a `node` child started by bare name reports `process.execPath` as `node`, and `ps` is refused,
so another process's launch command cannot be read. Detect it from the child (`spawnSync("node", ["-p",
"process.execPath"])`), not from an environment variable, and skip only the affected case with
`ctx.skip(<reason that names the sandbox>)`. `run-script.test.ts` (`PRINTS_EXEC_PATH`) and
`epic-doorbell-246-qa.test.ts` (`launchCommandReadable`) do this; outside the sandbox nothing is skipped.

**A listed script is never spawned directly with a Node flag (`392`).** `run-script.test.ts` rejects `spawnSync(process.execPath | "node", [<listed script>, …])` even when `NODE_OPTIONS` carries the flag. A Node flag leads argv of a real spawn, as in `["--require", preload, script, …]`.

## Full runs take turns on one machine (`195`, `295`)

`just verify` and `just test` (root and `apps/maestro`), and the root's `pnpm verify` and `pnpm test`, run their
tests through `scripts/with-verify-slot.mjs`: one full run at a time across the host terminal, sandboxed sessions,
linked worktrees and worker containers. The queue is `<main checkout>/.claude/logs/verify-slots/`, which every
worker container mounts writable.

**What you see, and what to do:**

| Line | Meaning | Do |
| --- | --- | --- |
| `another full run is using the machine, waiting for it (<checkout>, since <time>)` | your run is in line | wait, do not start another |
| `refused, a full run is already going or waiting in this checkout` (exit 75) | only from the `just` recipes | wait for the first one's result |
| `checking that it is still alive...` | an earlier run left a record; a dead one is cleared after about 30 s | wait |
| `this run is NOT queued ...: <why>` | the folder can't be used (not writable, a symbolic link), or the run lost its turn; it runs anyway | check that no other full run is going before you trust a timeout failure |

- **A Claude Code command stops after 10 minutes at most**, and waiting counts. Start a full run in the background
  (`run_in_background`) and wait for its end. If a command was cut off, its run may still be going: do not start
  another, a second `just` run is refused while the first is alive.
- A killed run's turn is taken over after about 30 s of no heartbeat. Nothing needs cleaning by hand.
- A direct `pnpm verify` or `pnpm test` is never refused, it waits: `merge` calls it and would report a refusal as
  failed tests.
- `MAESTRO_VERIFY_SLOTS`: how many runs may go at once. Default 1; `0` turns the queue and the refusal off.

**Known limits:**

- Not queued: `pnpm --filter <pkg> ...` runs, single test files, and the lint and check that `verify` runs before its
  turn (so a second `just verify` is refused only after its own lint and check).
- A second clone of the repository has its own queue, and so does a worktree that still has the script from before `295`.
- `merge` (and the `tested` command of `288`) hide the waiting line until they finish.
- A worker can hold the queue, on purpose or by accident. `MAESTRO_VERIFY_SLOTS=0` is the way out.
- No first-come order: any waiter may get the next turn.

`test/core/verify-slot.test.ts` runs a copy of the script in a throwaway repository, so it never touches the real
queue. Keep it that way: the script finds the queue from its own location, not from `cwd` or a variable.

## Full-run figures in the log (`299`)

`scripts/with-verify-slot.mjs` appends one line per run whose command starts to
`<main checkout>/.claude/logs/verify-runs.jsonl`. `just verify-stats` (`scripts/verify-runs.mjs summary`) reads it.
The measuring code is `scripts/verify-runs.mjs`; its test is `test/core/verify-runs.test.ts`.

**Where and what is written:**

- Beside the queue folder (`verify-slots/`), never inside it, so `MAESTRO_VERIFY_SLOTS=0` leaves the queue alone.
  Host sessions, linked worktrees and worker containers all write here. Git-ignored (`**/.claude/logs/`).
- Past 1 MiB the file moves to `verify-runs.jsonl.old`, replacing the previous one. A line is at most 4000 bytes,
  written in one `O_APPEND` write, so two runs finishing together each write a whole line.
- Written after the turn is released. A measuring or writing failure prints one `verify slot: this run is not
  recorded` or `... not measured` notice and never changes the exit code.
- Content is untrusted (workers can write to it): symbolic links to the folder, the log or `.old` are refused,
  reads are bounded, and the summary recomputes `counted` and `reason` instead of trusting the stored mark.
- Fields: checkout, dir, command, environment (`host` | `docker`), platform, waitMs, queuedAlone, queue, start,
  durationMs, exitCode, signal, peakRamMb, averageCores, cache, cacheRule (`2` from `423`), atStart (totalRamMb, availableRamMb, cores,
  loadAverage), cgroupMemoryPeakMb, sampleIntervalMs, overhead (samples, samplingMs, cacheScanMs, wrapperCpuMs),
  counted, reason.
- Runs that never started write no line: a duplicate refusal (exit 75), or an interrupt while waiting.
  A command that cannot start is recorded as exit `127`, failed.

**How each figure is measured (Linux only):**

- **Duration** starts when the command starts, not when it queues. The wait is `waitMs`.
- **Sampling** every **500 ms**. A RAM peak shorter than that can be missed.
- **Peak RAM** is the highest sum of `VmRSS` over the command's process tree, walked through
  `/proc/<pid>/task/<tid>/children` (a full `/proc` scan where that file is missing). RSS counts a shared page once
  per process, so this is an **upper bound**. PSS is closer but reads every mapping of every process at each sample,
  too costly at 500 ms.
- **Average cores** is CPU of every process the command started and waited for, short-lived ones included: the
  change in the wrapper's `cutime + cstime` (`/proc/self/stat`), divided by duration. It only counts processes the
  kernel has reaped by the time the command ends.
- **Start totals** (`atStart`) describe the machine. In Docker they describe the **Docker machine, not the host**.
- **`cgroupMemoryPeakMb`** is the container's cgroup `memory.peak`. It also counts the Claude session and file cache,
  and it is a peak since the container started. It is an **extra labelled field, never the peak RAM**.
- **macOS host:** duration is recorded; `peakRamMb`, `averageCores`, `availableRamMb` and `cgroupMemoryPeakMb` are
  `unknown`, never `0`. A Docker worker on a Mac is Linux, so it is measured.
- **Cache result** (`cache`) uses three things: the `<hash>-meta.json` names and mtimes in the Turborepo cache folders
  before and after the run (`TURBO_CACHE_DIR`, else the main checkout's and the checkout's `.turbo/cache`); whether
  the run's own `apps/maestro/.turbo/turbo-test.log` was rewritten, watched from start to end (`423`); and whether
  those folders can be written. A new meta whose manifest lists the test log is `ran`, whatever the exit code. A
  failed run with no such meta is `cache unknown`. A successful run whose log was written at least 2 s apart is `ran`, even with no new meta: a
  container's cache is read-only, so turbo saves nothing (`workers-and-landing`, Container). Otherwise a successful run
  is `cached` when the folders can be written, or when the log stays untouched, or when it was rewritten in one go
  with the size of a saved log; else `cache unknown`. A command without `turbo` is `not cached`.
  `TURBO_RUN_SUMMARY` was not used: it prints a line into the caller's output, and this must change nothing visible.

**What `just verify-stats` counts:**

- Counted: exit `0`, no signal, queued alone (queue `alone`), and cache `ran` or `not cached`.
- Left out, listed by reason: `interrupted`, `failed`, `possibly overlapping` (queue `N slots`, `off`, `not queued`
  or `lost its turn`), `cached`, `cache unknown`. Unreadable lines are counted too.
- **Old Docker marks (`423`).** Before `423` every successful Docker run was marked `cached`, executed or not. A Docker
  line marked `cached` with no `cacheRule: 2` is left out as `marked cached by the old Docker rule`, and the summary
  says those marks are unreliable. The log is not rewritten. Lines from `423` on are judged by the rule above.
- Grouped by environment, folder and command. Each cell gives median / highest over the counted runs, and their number.

## The `CLAUDE_CODE_SESSION_ID` rule, because nothing about a green run reveals a violation

That variable is set in the environment of a real Claude Code session, and a hook spawned with
`{ ...process.env }` inherits it. A test that neither sets nor deletes it picks up **the developer's
own session id**: inside a session the hooks write into `<tmp project>/.claude/maestro_sessions/<the
dev's session>/`, and outside one they write nothing at all, because no id resolves. Either way the
assertions look somewhere the test did not choose, and the same test passes for different reasons —
or passes vacuously — depending on where it was run from. So the env helper always either sets the
variable to a pinned id or deletes it outright:

```ts
function hookEnv(root: string, sessionId: string | null): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, CLAUDE_PROJECT_DIR: root, HOME: tmp };
  if (sessionId === null) delete env.CLAUDE_CODE_SESSION_ID; // the "no id resolves" arm
  else env.CLAUDE_CODE_SESSION_ID = sessionId;
  return env;
}
```

`null` is not "leave it alone" — it is the explicit no-id arm, which is a case worth testing
(every caller must degrade and still exit 0). Deleting is how you get it. The general rule behind
all three: **an ambient environment variable that changes where a spawned process writes must be
set or deleted by the test, never inherited.**

## A hook that leaves a detached process behind (`141`)

`spawnSync` covers one-shot hooks. `maestro-session-heartbeat` instead spawns a **detached,
long-lived** watcher and exits; `test/core/session-heartbeat-cli.test.ts` is the worked example.

- **Track and `SIGKILL` every detached pid in `afterEach`.** They are not children of the test, so
  nothing reaps them; a leaked one keeps writing into a later test's tmp project.
- **Kill a stand-in parent, then `await` its `'exit'`.** An unreaped zombie still passes
  `process.kill(pid, 0)`, so the watcher would think its parent alive.
- **Treat `/proc/<pid>/stat` state `Z` (or `X`) as dead** for reparented children the test cannot reap.
- **Poll with a deadline** (`until(label, fn, timeoutMs)`), never a fixed sleep.
- **Each sandboxed Bash call has its own PID namespace**: a leftover process cannot be inspected
  with `ps` from a later call, so clean up inside the test, not afterwards by hand.

## Testing channel scopes (`144`)

`test/core/channel-scope-collision.test.ts` is the worked example.

- **A claim records `active_task` since `147`**, so `maestro-task-status.cjs claim` and
  `maestro-set-session-workflow.cjs <workflow> --task <file>` both move the session to `task-<NNN>`
  (and a switch retires the prior scope). A claim with no resolvable session id still leaves
  `session-<id8>`. Worked examples: `test/core/channel-scope-gaps.test.ts`.
- **A worktree session's `session.json` (and `run_id`) lives in the worktree's
  `.claude/maestro_sessions/<id>/`** (`074` pointer), while its hooks run with `CLAUDE_PROJECT_DIR`
  set to the main checkout. Read the run_id from the worktree root.
- **Session ids sharing their first 8 chars share a `session-<id8>` scope.** Give each fixture
  session a distinct 8-char prefix, or two "isolated" sessions collide by construction.

## Route checks need an active workflow (`160`)

The route check (`unrouted`, and `blocked` in place of it) runs only when `activeWorkflowRoutes`
(`maestro-subagent-log.js`) resolves a workflow: `maestro.json` at `version: 3`, and `session.json`
naming the active workflow. Without one the check is skipped, so a stop with an unknown label is not
flagged. A stop is judged at all only when its agent type maps to a workflow instance. Before that
stop, the fixture needs:

- `node <root>/.claude/scripts/maestro-render-orchestrator.cjs <root>`
- `node <root>/.claude/scripts/maestro-set-session-workflow.cjs <workflow>`, with the session env set

Worked example: `test/core/interim-stop-160.test.ts`, "an unknown route in the active workflow is flagged unrouted".

## Date fixtures against the dispatch time (`153`)

The handoff hooks take their run start from the log's last `kind:"dispatch"` entry for the agent
(written by SubagentStart). Any hand-back or file-write whose transcript `timestamp` is earlier than
that dispatch minus 1 s is read as an earlier run's and ignored, so a fixture dated before the test's
own dispatch silently looks stale.

- Date the fixture transcript after the test's dispatch. The shared `handbackTranscript` helper in
  `test/core/runtime-version-and-payload.test.ts` uses `2099-` timestamps for this reason.
- For the stale path, rewrite the dates to the past (that file swaps `2099-` to `2001-`), so the
  call reads as an earlier run's.

## A clean-HEAD baseline from a worktree

To tell whether a failure predates your change, run the unit project on a clean HEAD. From a task
worktree, `pnpm --filter maestro test` and `pnpm --filter maestro exec` resolve the **main checkout**,
so they test the wrong code. Run vitest directly instead: point `--root` at the worktree's
`apps/maestro`, and symlink that worktree's `node_modules` to the main checkout's so the binary and
its dependencies resolve. The unit project is `vitest run --project unit` (`apps/maestro/package.json`
`test` script; `vitest.config.ts`). Reported by a test run; not re-run when this was written.

## Driving a resume and a gap acknowledgement (`159`)

Both run through the installed hooks, so the fixture feeds each `SubagentStart`/`SubagentStop` the
payload Claude Code would send. What each outcome needs, read from source:

| To get | Needs | Source |
| --- | --- | --- |
| A resume `agent_id` | a `kind:"handoff"` entry for that bare type with `origin` and `agent_id`, from a stop that is not a meeting turn or owner run. **No `HANDOFF:` label needed.** Nothing prints when the workflow maps that type to more than one instance. | `resumeTarget`, `agentRunsFromLog` (`agent-runs.ts`) |
| A `deliver:` line | the payload in the target's lane stamped with the session's `run_id`. The sender's own `SubagentStop` writes that stamp, so run that stop after the payload write. | `pendingResumeDeliveries`, `writeStamp` |
| A `missing:` line | the **latest** workflow handoff carries a label, and its route expects that payload from the sender. A label-less stop cannot produce it. | `latestWorkflowHandoff`, `missingLoopbackPayload` (`resume-delivery.ts`) |
| The resumed run's files retired | its own `SubagentStop`, with or without a `HANDOFF:` line. Logged as `channel_delivery` with `via: "resume"`. | `maestro-subagent-log.js` |
| A scribe's gap acknowledged | a `SKILL_GAPS_HANDLED: <file>, …` line in that scribe's final message. The line alone is enough: no label, and meeting participants and owner runs are skipped. | `parseGapsHandled`, `acknowledgeGaps` (`handoff-channels.ts`) |

A resume is **not** one dispatch. Every `SubagentStart` appends its own `kind:"dispatch"` entry
(`maestro-subagent-log.js`, no dedupe), so a resumed `agent_id` has two: the original and the resume's.
A fixture that asserts one dispatch per agent hides this; any reader that counts dispatches must
dedupe by `agent_id`. The post-mortem digest keeps the first dispatch and the last handoff per `agent_id`.

- A scribe stop that ends with only `SKILL_GAPS_HANDLED:` acknowledges its gaps and still counts as a
  completed run. That is how to cut a scribe off in a test.
- Restore and age checks compare a file's mtime with the log's `ts`. Write the payload, then run the
  stop that must follow it, with a gap between the two. A separate spawn is enough in practice; do
  not write and stop in the same millisecond.
