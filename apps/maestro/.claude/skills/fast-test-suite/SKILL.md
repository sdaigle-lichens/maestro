---
name: fast-test-suite
description: "Keeps the apps/maestro unit suite fast. Use when adding, changing or pruning tests, or measuring and reporting the suite's wall time."
---

# Keep the suite fast

Rules for every test-agent run that adds, changes or removes tests under `apps/maestro/test/`. The
target is the unit-suite wall time `apps/maestro/CLAUDE.md` records; the method behind these rules
is task 214 (`.claude/maestro-tasks/214-cut-the-unit-suite-s-wall-time-by-testing-logic-in-process-and-spawning-each-script-only-to-prove-it-runs.md`).

1. **Measure before you change anything**, on the test files you are about to change (list them in
   place of `<files>`). Only when the task is about the suite's own speed, leave `<files>` out and
   measure the whole suite: for any other task the full suite runs once, at the landing.

   ```bash
   pnpm --filter maestro exec vitest run --project unit <files> --reporter=json --outputFile="$TMPDIR/unit-before.json"
   node -e 'const r=require(process.argv[1]),f=r.testResults;console.log("wall",((Math.max(...f.map(t=>t.endTime))-r.startTime)/1e3).toFixed(1)+"s");f.map(t=>[(t.endTime-t.startTime)/1e3,t.name]).sort((a,b)=>b[0]-a[0]).slice(0,5).forEach(([s,n])=>console.log(s.toFixed(1)+"s",n))' "$TMPDIR/unit-before.json"
   ```

   It prints the wall time and the five slowest files. Wall time, not summed time, is the target.

2. **Write new tests cheaply**: starting a process is the expensive part (about 50 ms per Node
   process on a quiet machine, far more under the parallel suite), so one spawn costs more than
   many in-process assertions.
   - **Run a plugin script with `runScript`** from `test/helpers/run-script.ts`, not with
     `spawnSync("node", …)`:

     ```ts
     const { status, stdout, stderr } = runScript([path.join(root, ".claude", "scripts", "maestro-epic.cjs"), "list"], {
       cwd: root,
       env: pinnedEnv(home),
       input: "", // what the script reads from stdin
     });
     ```

     It evaluates the real script inside the test worker, with its own argv, env, cwd, stdin and exit
     code, for a small part of the cost of a process (`docs/test-suite-timings.md` has the figures).
     `runScriptOrThrow` is the `execFileSync` form. A script not in its `IN_PROCESS` list (the hooks
     that read stdin asynchronously, the worker launcher) is spawned as before, so use it for any script.
     - Keep a real `spawn` only when the process itself is under test: signals, callers racing each
       other, stdin that arrives late, a watcher, Node flags.
     - `run-script.test.ts` fails when a test starts a listed script with `spawnSync` or
       `execFileSync`. Convert the call; don't work around the check.
     - "needs a real process" or "process.exit() was caught" means the script did something the runner
       cannot reproduce. Spawn that one command (`needsProcess` in the helper) instead of changing the
       script for the test.
     - A new script that finishes synchronously (no timer, promise or `process.stdin`) goes in
       `IN_PROCESS`; `run-script.test.ts` then compares it with a real process by itself.
     - A result you doubt: rerun the file with `MAESTRO_TEST_SPAWN=1`, which spawns every call. A test
       that passes one way and fails the other is a bug in the runner or the test.
   - Test the pure function in-process first: every branch, malformed input and boundary case.
     Keep at most one script-run or real-git test per behaviour (plus one failure run when
     the exit code or stderr is the contract), there only to prove the script or git path runs.
     `runScript` makes a run cheaper, not free: the git commands the script runs are still real.
   - No logic in-process yet? Add a seam instead of a spawn: pull the decision into a function and
     inject the side effect (a runner, a clock, a timeout), as `runPrune` in
     `src/core/worker-prune.ts` does. Trap: a seam in the import graph of
     `src/core/plugin-entries/` changes the generated plugin libs. Run `just plugin-libs` and
     `pnpm --dir <worktree> refresh:runtime` before the review (a Docker worker runs it itself, `437`; another session that cannot run it asks for that line
     on the host: a worker whose questions go to its manager files a `question`; any other worker in an epic
     with a manager reports it to the manager first; with no epic or no reachable manager, ask the user), and bump the
     maestro plugin's patch version.
   - Don't multiply script runs across a matrix (reasons × script copies × cases). Test the matrix on
     the function and run each script copy once.
   - A fake `docker`/`git`/`gh` CLI is an `sh` script, not a Node script: a Node fake starts a
     Node process on every call.
   - A test that starts `pnpm` under an empty HOME: a launcher on PATH that keeps its pnpm in HOME downloads
     it again on every start (seconds, and a failure offline). Start `process.env.MAESTRO_TEST_PNPM` instead,
     the real pnpm `vitest.config.ts` found from `npm_execpath` (set only under `pnpm`; absent when vitest
     runs directly, and then PATH stays as it is). See `pnpmFolder` in `test/core/verify-slot.test.ts`.
   - An offline run needs the proxy variables (`HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, and their lowercase
     forms) pointed at a closed local port. The sandbox alone is not offline: the npm registry answers through its proxy.
   - Build temp projects and repos once in `beforeAll` or a shared fixture, and reset what a test
     changes. When tests write to the fixture, build it once with `fromTemplate`
     (`test/helpers/template.ts`) and copy it in `beforeEach`. Do not rebuild it per test.
   - Renderer tests that mount a route tree per test: import the tree once in a `beforeAll` with its own
     limit (hooks get 10 s by default), and give each mount its own host and root. A mount whose test timed
     out can still hold an `act()` scope open and fail every later test, so `afterEach` waits (bounded) for
     the mounts that test started before it unmounts.
   - Add to an existing test file on the same subject rather than a new `<subject>-rN.test.ts`: a
     new file pays the setup again.
   - Never use a fixed sleep. Wait on a condition (a file, an event, `cdp.waitFor`) with a timeout,
     and give lock waits, polls and retries a short timeout option for tests.

3. **Prune what you touch**: only in files the task already touches. Name a slow file you would
   have no other reason to open in your report as a candidate for a new task.
   - Remove or shrink to its in-process core a long test whose value is small next to its run time.
   - Remove tests that no longer match the scope of the code they cover, and duplicates of a
     behaviour already tested elsewhere.
   - Never lose an assertion: move a behaviour check in-process or keep it spawned. Merging exact
     duplicates is fine; dropping any other test needs the user's go-ahead. Every script the file
     covers is still run by at least one test. For a script in `IN_PROCESS`, `runScript` counts:
     `run-script.test.ts` holds the run in a real process.

4. **Measure after**: rerun step 1 on the same files, plus any you added, with `unit-after.json`. A
   file that got clearly slower is a finding to report, not a detail. So is, in a suite-speed task, a
   whole-suite wall time clearly past the target recorded in `apps/maestro/CLAUDE.md`.

5. **Report in your handoff**: the durations before and after of the files you added or changed (the
   suite's wall time only in a suite-speed task), and each removed test with the reason.

**Before the landing (`438`).** `just affected-tests` runs the tests a change affects (imports, changed message or command text, a fixed guard list) and prints counts, failures and a log path. It exits 2 `INCOMPLETE` when it cannot work out the selection. It lowers the misses; the full run at the landing stays.

Not covered here: how to split work into passes (the test agent's own file) and the Electron CDP
harness (`test-maestro`).
