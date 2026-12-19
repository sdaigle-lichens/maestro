# Report r134: 359-re-recording-a-plan-with-plan-keeps-the-steps-already-finished.md

- Task: 359-re-recording-a-plan-with-plan-keeps-the-steps-already-finished.md
- Written: 2026-12-19T00:50:16.964Z
- From session: token-saving-359

Red suite: 359 `tested` on 6c7849819f4e (contains 8a1b8197) failed: 2 tests in 1 file of 10458 (469 files passed). Recorded RED. Log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261219T005001.log

Failing: apps/maestro/test/core/human-review-gate-e2e.test.ts > "re-recording the plan resets the loop-back counter" (plugin copy and local copy), line 100:
    cli("plan", "human review"); cli("plan-step", "human review", "pending"); // loopbacks 1
    cli("plan", "human review");
    expect(planState().loopbacks).toBeUndefined();   // received 1
    expect(ask()?.permissionDecisionReason).toContain(review(1));

Cause: the worker's own change. This existing test pins the old behaviour (re-record resets the loop-back count); the 359 ticket requires the opposite ("The plan's loop-back count is kept across a re-record"). The test was not among the affected tests run earlier (an affected-test selection miss on my side).

Proposed fix (one attempt, via @test in this worktree): change the test to the ticket's behaviour: after the re-record, loopbacks stays 1 and the gate asks for the round the kept count gives (round 2 review file, the human review stop being pending again), renamed "re-recording the plan keeps the loop-back counter (359)". This changes an existing test's expectation to match the ticket, not weakening what it checks; if you count it as changing a test the user must approve, please relay. Then rerun the file, parity, and `tested` again with the same --base.

No commit made for the fix yet; nothing approved. Waiting for your routing.
