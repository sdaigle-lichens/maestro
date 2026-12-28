# just verify-stats counts the full test runs of Docker workers

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

`just verify-stats` summarises what each full test run cost (duration, peak RAM, average cores), per environment. It never shows a figure for Docker: every successful run recorded in a worker container is marked "cached" and left out, so the Docker row reads unknown. Make a full run that really executed in a container count, without ever counting a replay.

What the log shows (`.claude/logs/verify-runs.jsonl` in the main checkout, read 2026-12-28): 89 successful Docker runs, all marked cached, lasting 87 to 260 seconds (median 109), 88 of them above 1 average core. On the host, 19 runs marked ran lasted 119 to 226 seconds, and the 3 marked cached lasted 0 seconds. So the Docker runs executed and the mark is wrong.

How the mark is decided today: a Turborepo run counts as ran only when a new cache meta file appears, during the run, in a cache folder the recorder looks at, and that entry holds the test log. When a successful run leaves no such file it is called cached. Assumed, unverified cause: in a worker container the run saves no cache entry in a folder the recorder can see, for example because the main checkout is mounted read-only there. Find the real cause first.

Decide ran or cached from evidence that holds in both environments. Duration or core use alone is not proof: use it only as a named, conservative fallback, if at all. What cannot be decided stays "cache unknown", never ran. The test run's own output, exit code and git status stay as they are, and a recording problem still never fails a run.

Runs already in the log with the wrong mark: either count them again through a rule that cannot count a replay, or have the summary say that older Docker marks are unreliable. Do not rewrite the log file. State the choice and the reason in the done report.

The change covers two development scripts and their tests. Nothing under `plugins/` changes, and there is no version bump.

## Acceptance criteria

- [ ] The done report names the cause of the wrong mark, with the evidence for it, or says plainly what could not be confirmed from the host.
- [ ] A test that reproduces the container's situation (a successful Turborepo run that executed the tests and left no new cache entry where the recorder looked) fails before the change and passes after it: the run is counted.
- [ ] A replayed run is still marked cached and left out in both environments, and a run whose result cannot be decided is marked cache unknown and left out; both are tested.
- [ ] The runs already recorded are handled as described: counted by a rule that is tested against a replay, or named as unreliable in the summary. The log file is not rewritten.
- [ ] The output, exit code and git status of the measured command do not change, and a recording failure still does not fail the run.
- [ ] The done report lists one open check: on the next real Docker worker run that has this change, the run is marked ran and `just verify-stats` shows Docker figures.
- [ ] The full verification is green in its one run at the landing.

## Touched surfaces

- scripts/verify-runs.mjs
- scripts/with-verify-slot.mjs (only if the evidence is gathered there)
- apps/maestro/test/core/verify-runs.test.ts
- apps/maestro/test/core/verify-slot.test.ts (only if with-verify-slot.mjs changes)
- parallel OK with 422: no shared file, either merge order

## Blocked by

None — can start immediately
