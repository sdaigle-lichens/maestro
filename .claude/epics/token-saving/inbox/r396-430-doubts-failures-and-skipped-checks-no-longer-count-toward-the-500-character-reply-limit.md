# Report r396: 430-doubts-failures-and-skipped-checks-no-longer-count-toward-the-500-character-reply-limit.md

- Task: 430-doubts-failures-and-skipped-checks-no-longer-count-toward-the-500-character-reply-limit.md
- Written: 2026-12-29T01:33:14.386Z
- From session: token-saving-430

Red suite: 430-doubts-failures-and-skipped-checks-no-longer-count-toward-the-500-character-reply-limit.md
Merge turn: merged 6134306b0b0f22836160a9abfc3d415ba2b84fae into task-430 (clean, bookkeeping only) -> 5061d48c82aeea19def2f9dbff98d6a1da34f7b7.
tested --base 6134306b: VERIFY FAILED (exit 1), recorded RED for 5061d48c. Log: /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261229T013300.log
Result: 1 file failed | 539 passed; 2 tests failed | 12618 passed | 13 expected fail | 22 skipped.
Failures, both in apps/maestro/test/core/test-known-gaps.test.ts (not touched by 430, missed by the affected-test runs):
- "the previous test reports are prior seeds, so an unedited copy upgrades" (line 108): expects a prior seed containing "knownGaps".
- "both accept the full suite left to the landing as the stated reason, and keep the old bodies as priors (298)" (line 131): expects priorReportSeeds("test")[0] to hold the JSON-era body and [1] 'full suite: left to the landing'.
Cause: the worker's change. 430 dropped the JSON-era report bodies from report-defaults.ts priors (now [pre-428, 428]); this test pins those older priors.
Classification: worker-broke (the worker's change broke a test).
Fix options (one attempt): (a) keep the JSON-era bodies as earlier priors, so copies that old still upgrade and the test stands unchanged; (b) move the test's assertions to the kept priors, which drops coverage of the JSON-era upgrade (that could count as weakening a test). Leaning to (a).
Nothing fixed, rerun or approved; waiting for your routing.
