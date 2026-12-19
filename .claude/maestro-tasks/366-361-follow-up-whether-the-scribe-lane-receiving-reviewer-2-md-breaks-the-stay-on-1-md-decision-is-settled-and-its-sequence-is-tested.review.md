# 366 — commit request

## Changed
- apps/maestro/test/core/channel-rounds-hooks-361.test.ts — one new F3 hook test
- .claude/maestro-tasks/notes/366-p049-scribe-lane-reviewer-2.md — new investigation note
- .claude/skills/maestro-architecture/sub-concepts/channels.md — one clause on the F3 scribe-lane bullet (a host-run path under .claude/skills/**)

## Did
- @test: settled p049 as the designed gap-report move (writeStamp moves a scribe-lane gap report to nextFreeLanePath, which checks only the live lane, so .consumed/scribe/reviewer.2.md does not block live reviewer.2.md), not a break of F3. Named the existing 361 tests checked (channel-rounds-361: 7, channel-rounds-hooks-361: 11). Added the test "F3: a reviewer's ordinary payload to the scribe lane after .consumed/scribe/reviewer.2.md exists stays on reviewer.1.md".
- @reviewer: SUCCESS; checked the verdict against handoff-channels.ts.
- @scribe: added one clause to the channels.md F3 bullet.

## Deviations from the ticket
- None. No defect was found, so no source fix, lib rebuild, plugin bump or refresh:runtime.
- Caveat: p049 did not keep the file's body, so the gap block that caused the move is inferred from the code, not proven.
- No negative control: no source change was made, so the test was never seen failing.

## Verified
- Commit: fb00b312df1ae9f0ff0f2e411f69c538c4946985 (committed under the approval recorded for 640912b4); merge-turn commit approval requested for it.
- `pnpm --filter maestro exec vitest run test/core/channel-rounds-361.test.ts test/core/channel-rounds-hooks-361.test.ts`: 19 passed, 0 failed. Typecheck clean; prettier and eslint clean on the test file.
- full verification left to the landing

## Proposed commit message
test(channels): settle p049 scribe-lane reviewer.2.md as the designed gap-report move (366)

Adds an F3 hook test: a reviewer's ordinary payload to the scribe lane
after .consumed/scribe/reviewer.2.md exists stays on reviewer.1.md.
Notes the investigation and clarifies the channels sub-concept.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

## Merge turn
Next: git -C /Users/samueldaigle/Documents/gits/maestro-task-366 merge 640912b47a72bfdf3226f2f4861eebdd88e2dbd6 (already an ancestor of fb00b312, so it should report "Already up to date"), then tested --base 640912b4.

## Merge plan
- Commit: fb00b312df1ae9f0ff0f2e411f69c538c4946985 (task-366), contains base 640912b47a72bfdf3226f2f4861eebdd88e2dbd6 (merge was "Already up to date").
- tested --base 640912b4: first run RED (1 flaky test: epics-cli.test.ts:1388, "w2" matched a random /tmp path, routed as temporary by the manager); rerun GREEN, recorded. full verification green on it. Log: .claude/logs/verify-20261219T143422.log
- The merge runs on the host (merge-plan / excluded merge). It touches .claude/skills/maestro-architecture/sub-concepts/channels.md, a host-run path, so it needs the user's recorded answer (host-run-change).
- Follow-up worth queuing: make the epics-cli (176) "w2" assertion independent of the temp path.
