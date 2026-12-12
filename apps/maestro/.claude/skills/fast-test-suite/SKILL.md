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
   - Test the pure function in-process first: every branch, malformed input and boundary case.
     Keep at most one spawned-process or real-git test per behaviour (plus one failure run when
     the exit code or stderr is the contract), there only to prove the script or git path runs.
   - No logic in-process yet? Add a seam instead of a spawn: pull the decision into a function and
     inject the side effect (a runner, a clock, a timeout), as `runPrune` in
     `src/core/worker-prune.ts` does. Trap: a seam in the import graph of
     `src/core/plugin-entries/` changes the generated plugin libs. Run `just plugin-libs` and
     `pnpm refresh:runtime` (in a sandbox, hand the user `! pnpm refresh:runtime`), and bump the
     maestro plugin's patch version.
   - Don't multiply spawned runs across a matrix (reasons × script copies × cases). Test the matrix
     in-process and spawn one run per script copy.
   - A fake `docker`/`git`/`gh` CLI is an `sh` script, not a Node script: a Node fake starts a
     Node process on every call.
   - Build temp projects and repos once in `beforeAll` or a shared fixture, and reset what a test
     changes. Do not rebuild them per test. Keep `beforeEach` when a test writes to the fixture.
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
     covers stays spawned by at least one test.

4. **Measure after**: rerun step 1 on the same files, plus any you added, with `unit-after.json`. A
   file that got clearly slower is a finding to report, not a detail. So is, in a suite-speed task, a
   whole-suite wall time clearly past the target recorded in `apps/maestro/CLAUDE.md`.

5. **Report in your handoff**: the durations before and after of the files you added or changed (the
   suite's wall time only in a suite-speed task), and each removed test with the reason.

Not covered here: how to split work into passes (the test agent's own file) and the Electron CDP
harness (`test-maestro-desktop`).
