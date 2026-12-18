# Report r094: 352-the-guard-list-sends-a-change-to-the-code-built-plan-through-the-cold-review.md

- Task: 352-the-guard-list-sends-a-change-to-the-code-built-plan-through-the-cold-review.md
- Written: 2026-12-18T21:07:03.382Z
- From session: token-saving-352

Outcome: 352 done and committed on task-352.

Commit: a4e8206a660ab0e7f91640ae563cadc3e3034e2e (commit stop approved by the user's record at 2765ddfc).
Run on it: guard-diff-check.test.ts 14/14 green; type check green; lint-file green; mutation check (removing the plan.ts line from guarded-files.txt fails the new case). Full verification left to the landing (the merge turn's tested run).

What changed:
- .claude/skills/guard-design/guarded-files.txt: new block "The code-built session plan (348)", listing plan.ts, next-action.ts, handback-judge.ts, success-path.ts, maestro-next-action.js and maestro-set-session-workflow.cjs. handback-judge.ts and success-path.ts are listed, not left out: handbackRoute moves the plan, successPathSteps gives its steps, and bareAgentName feeds channel-write-guard confinement. The reviewer confirmed this choice.
- apps/maestro/test/core/guard-diff-check.test.ts: a new case; each plan writer selects cold-review, and so does a committed plan.ts change found through main..HEAD.
- .claude/skills/guard-design/SKILL.md (+ scribe-output/guard-design.ast.json): the scribe names the new block (stamped v2.25).

Path: @backend -> manager review (m016 on-track) -> guard-diff-check printed skip (the diff touches only the list and a test, neither of them guarded), so the success edge went to @test -> @test -> @reviewer (PASS) -> @scribe.

Findings: the p035 HANDOFF parser bug ("success</result>") forced manual routing 4 times in this run (@backend, @test, @reviewer, @scribe); @backend was also resumed once for a clean line, which did not help. Per q017 no follow-up was filed (357 covers it).
Reviewer warnings, not blocking: no test asserts the list comment's wording, and "these write the plan" is loose for handback-judge.ts and success-path.ts (the next sentence of the comment states their roles).
Post-mortem: none recorded (the only problem is the known p035).
Merge note: the branch changes .claude/skills/** (a host-run path), so the merge needs the user's recorded answer. No plugin change, no version bump, no refresh.
Suggested ticket changes: none.
