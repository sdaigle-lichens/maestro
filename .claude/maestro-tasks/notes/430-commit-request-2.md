Commit request 2, task 430 (red-suite fix r396, option (b)), on 5061d48c82aeea19def2f9dbff98d6a1da34f7b7 (task-430 after the merge of 6134306b).

Message: test(maestro): test-known-gaps pins the kept 425 and 428 prior bodies (430)
File: apps/maestro/test/core/test-known-gaps.test.ts only (+10 -6): the comment and the prior assertions of the 2 failing tests. Length 2 kept; each kept body asserted by text telling it apart from the other and the current one; full-suite-left-to-the-landing check kept on both. Nothing else removed or loosened.

Checks on the uncommitted tree: vitest test-known-gaps.test.ts 13/13; the 14 other files using priorReportSeeds or the PRIOR bodies (reports, handoffs, report-once-428, report-defaults, short-reply-425, hint-text-336, scribe-ending-rule-239, test-hints-155, report-reconcile, report-reconcile-344, refresh-checkout-seeds-171, test-reviewer-389, builder-followup-routes-239, report-seeds-reconcile-340) 401/401; just typecheck pass; lint-file pass. Full verification: next, `tested` on base 6134306b after this commit.
