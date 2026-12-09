---
name: fast-test-suite
description: "Keeps the apps/maestro unit suite fast. Use when adding, changing or pruning tests, or measuring and reporting the suite's wall time."
---

# Keep the suite fast

Rules for every test-agent run that adds, changes or removes tests under `apps/maestro/test/`. The
target is the unit-suite wall time `apps/maestro/CLAUDE.md` records; the method behind these rules
is task 214 (`.claude/maestro-tasks/214-cut-the-unit-suite-s-wall-time-by-testing-logic-in-process-and-spawning-each-script-only-to-prove-it-runs.md`).

1. **Measure before you change anything**:

   ```bash
   pnpm --filter maestro exec vitest run --project unit --reporter=json --outputFile="$TMPDIR/unit-before.json"
   node -e 'const r=require(process.argv[1]),f=r.testResults;console.log("wall",((Math.max(...f.map(t=>t.endTime))-r.startTime)/1e3).toFixed(1)+"s");f.map(t=>[(t.endTime-t.startTime)/1e3,t.name]).sort((a,b)=>b[0]-a[0]).slice(0,5).forEach(([s,n])=>console.log(s.toFixed(1)+"s",n))' "$TMPDIR/unit-before.json"
   ```

   It prints the wall time and the five slowest files. Wall time, not summed time, is the target.

2. **Write new tests cheaply**:
   - Test the pure function in-process first. Keep at most one spawned-process or real-git test
     per behaviour, there only to prove the script or git path runs.
   - Build temp projects and repos once in `beforeAll` or a shared fixture, and reset what a test
     changes. Do not rebuild them per test.
   - Never use a fixed sleep. Wait on a condition (a file, an event, `cdp.waitFor`) with a timeout.

3. **Prune what you touch**:
   - Remove or shrink to its in-process core a long test whose value is small next to its run time.
   - Remove tests that no longer match the scope of the code they cover, and duplicates of a
     behaviour already tested elsewhere.

4. **Measure after**: rerun step 1 with `unit-after.json`. A wall time clearly past the target
   recorded in `apps/maestro/CLAUDE.md` is a finding to report, not a detail.

5. **Report in your handoff**: wall time before and after, the durations of the slowest files you
   added or changed, and each removed test with the reason.

Not covered here: how to split work into passes (the test agent's own file) and the Electron CDP
harness (`test-maestro-desktop`).
