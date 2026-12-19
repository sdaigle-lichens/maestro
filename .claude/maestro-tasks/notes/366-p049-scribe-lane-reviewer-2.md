# 366 p049: is the scribe lane's reviewer.2.md a break of F3?

Answer: designed move of a kept scribe-lane gap report, not a break of F3. The reviewer's ordinary
payload (no gap block) never lands on `scribe/<sender>.2.md`. A file reaches that name only when
`writeStamp` moves a scribe-lane gap report off the `.1.md` slot.

## Source (apps/maestro/src/core/handoff-channels.ts)

- :232-235 `roundFileName`: the scribe lane is always round 1, so the sender's payload to scribe is `reviewer.1.md`.
  (Its only caller is handoff-payload.ts:134, and the only other writer of a scribe name is `laneFor`, :213, `.1.md`.)
- :417-421 `writeStamp`: a scribe-lane file whose body has a non-empty `skill_gaps` (or `concept_skill_gaps`)
  block (`hasGapBlock`, :450) is renamed to `nextFreeLanePath` (:434), the lowest `<sender>.<n>.md` with n >= 2
  not already in the LIVE lane. `.consumed/` copies do not count.
- So with `.consumed/scribe/reviewer.2.md` present (p049's 01:37 entry) a new gap report from the reviewer moves to
  live `scribe/reviewer.2.md`. That is the designed slot of a kept gap report (112), and it is what p049's
  `NEXT: ... deliver: .../scribe/reviewer.2.md` delivered.

## Caveat (not settled by the evidence)

p049 calls the file an ordinary payload, but records only `ls` and the NEXT line, not the body. The move happens
only when the body holds a non-empty `skill_gaps` block. If the file had none, the code path that produced
`.2.md` is not in the source, and that would be a break of F3. The test below shows an empty-`skill_gaps`
payload stays on `.1.md`.

## 361 tests checked

- apps/maestro/test/core/channel-rounds-361.test.ts (7 tests, pure helpers): round names, `roundFileName` (scribe
  always `.1.md`), `matchesRoundFile`, `newestRounds` (scribe kept whole), `highestLaneRound` (scribe skipped),
  `rerecordPlan` keeps `round_base`, F9 given-round missing payload.
- apps/maestro/test/core/channel-rounds-hooks-361.test.ts (11 tests before this task, real hooks in a temp project):
  loop-back backend->test->backend->test; no plan name `.1.md`; interim stop; F9; p018 retirement;
  round 10 beside round 2; F12 workflow switch; "two kept scribe gap reports from one sender survive a later stamp"
  (the gap move, `backend.2.md` then `backend.3.md`, with `.1.md` cleared); resume on newest round;
  scribe interim stop.
- Gap in the existing set: no test wrote an ORDINARY reviewer payload to scribe after `.consumed/scribe/reviewer.2.md`
  exists. The two gap tests use `backend` and a gap block.

## New test (this task)

apps/maestro/test/core/channel-rounds-hooks-361.test.ts, "F3: a reviewer's ordinary payload to the scribe lane after
.consumed/scribe/reviewer.2.md exists stays on reviewer.1.md". It runs through the installed SubagentStart/SubagentStop
hooks in a temp project. Asserts: `scribe/reviewer.1.md` holds the stamped payload, no live `scribe/reviewer.2.md`,
the consumed copy is unchanged, `roundFileName("reviewer","scribe",2)` is `reviewer.1.md`, and no missing_payload.
It passes on the current source, so it found no defect.

## Results

- `pnpm --filter maestro exec vitest run test/core/channel-rounds-361.test.ts test/core/channel-rounds-hooks-361.test.ts`: 19 passed.
- `-t F3`: the new test passes (1 passed, 11 skipped).
- `pnpm --filter maestro typecheck`: exit 0.
- `prettier --check` on the test file: pass. `eslint` on both 361 test files: exit 0.
- Negative control: not demonstrated (no source change allowed). The test would fail if `roundFileName` gave scribe
  a round number or `writeStamp` renamed an ordinary payload.

## Verdict

No F3 break in the code. p049 matches the designed gap-report move, provided its body had a non-empty `skill_gaps`
block. Confirming that needs the file body from the 01:40 run, which the post-mortem did not keep.
