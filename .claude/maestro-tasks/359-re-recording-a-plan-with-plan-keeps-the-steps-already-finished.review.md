# 359 — manager review brief (round 1)

## Goal
`maestro-task-status.cjs plan <labels...>` re-recording a plan keeps each matching step's status instead of resetting all to pending (post-mortem p038).

## Deviations
- @backend wrote no new tests; the tests covering every acceptance criterion are left to @test (next step, hints in the channel file).
- Parity test fails until the host runs `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-359 refresh:runtime` (read-only .claude/scripts in this container); will be asked before the commit stop.

## Decisions
- Labels match in order: the k-th copy maps to the old k-th copy only when both plans hold that label the same number of times; otherwise every copy stays pending (the "ambiguous" case). New labels pending, removed labels dropped.
- A finished review stop (manager/human review) reopens when an unfinished step now runs before it that did not before (new, ambiguous or moved ahead). A step already pending before it (e.g. after a loop-back that kept the manager review done) does not reopen it.
- `loopbacks` kept; the routed loop-back target dropped (positions change); `created_at` refreshed as before.
- `plan-step <label> pending` and the mark-task-done refusal unchanged.
- CLI prints "Kept from the earlier plan" / "Reopened" lines; falls back to a fresh plan on a stale bundle.

## Touches
- apps/maestro/src/core/plan.ts (guarded: new `rerecordPlan`)
- apps/maestro/src/core/plugin-entries/maestro-session.ts (export)
- plugins/maestro/scripts/maestro-task-status.cjs (plan command)
- plugins/maestro/scripts/lib/maestro-session.cjs (rebuilt)
- plugins/maestro/templates/maestro/SKILL.md (one sentence)
- plugins/maestro/.claude-plugin/plugin.json (0.16.124 → 0.16.125)

## Sibling impact
- maestro-task-status.cjs also touched by 350 (already merged; this branch is on it). Merge order with the "A" task: this task rebases, re-bumps above A and reruns refresh:runtime.
- plan.ts is guarded: the cold review (reviewer-cold) is expected after this stop.

## Questions
- None.

## Verified
- Uncommitted working tree on task-359 (base 38c33a1f). typecheck, lint, Prettier check and the existing plan tests (plan-357-forward-review, next-action-348, next-action-348-hooks, plan-reviewer-157) pass; parity fails pending the host refresh. Full verification left to the landing.


## Commit stop

Commit on task-359 (from base 38c33a1f), staging exactly these files:
- .claude/maestro.json
- .claude/scripts/lib/maestro-session.cjs
- .claude/scripts/maestro-task-status.cjs
- .claude/skills/maestro-architecture/SKILL.md
- .claude/skills/maestro/SKILL.md
- .claude/skills/task-queue/SKILL.md
- apps/maestro/src/core/plan.ts
- apps/maestro/src/core/plugin-entries/maestro-session.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/scripts/lib/maestro-session.cjs
- plugins/maestro/scripts/maestro-task-status.cjs
- plugins/maestro/templates/maestro/SKILL.md
- scribe-output/maestro-architecture.ast.json
- scribe-output/task-queue.ast.json
- apps/maestro/test/core/rerecord-plan-359.test.ts

Verified on this tree (uncommitted, base 38c33a1f) after the host refresh:runtime: parity.test.ts + rerecord-plan-359 + plan-357-forward-review + next-action-348 + next-action-348-hooks + plan-reviewer-157 + run-script: 7 files, 170 tests passed; typecheck, lint, Prettier check passed earlier (backend/reviewer). Full verification left to the landing.

Note: the change touches host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json runtimeVersion stamp) via the refresh and the scribe's developer-skill edits.

Proposed commit message:

```
fix(plan): re-recording a plan keeps the steps already finished (359)

`maestro-task-status.cjs plan` re-recording over an existing plan now carries
each matching step's status (labels matched in order; ambiguous or new labels
pending; removed labels dropped), reopens a finished review stop when an
unfinished step now runs before it, and keeps the loop-back count.
rerecordPlan in plan.ts, tests in rerecord-plan-359.test.ts, template sentence,
developer skills updated, plugin 0.16.125, libs and mirrors refreshed.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```


## Merge turn (commit stop for f2a7be70f383910f214340aeb18ee7b512de5a40)

Plan: merge the handed default-branch commit 8a1b8197856c4369676ae8e7d0c182ac5e306926 into task-359 (no rebase) with `git -C /Users/samueldaigle/Documents/gits/maestro-task-359 merge 8a1b8197856c4369676ae8e7d0c182ac5e306926`; resolve any conflict here and commit under this approval. Then re-bump plugins/maestro/.claude-plugin/plugin.json above 358's version (expected 0.16.126), ask for the host refresh:runtime, re-run parity and affected tests, run `tested` (full suite), then ask for the merge approval.


## Merge turn: version re-bump commit (on 93252cf4)

Merged 8a1b8197 into task-359 as 93252cf4 (conflicts only in .claude/skills/maestro-architecture/SKILL.md's version stamp, set to 2.41, and its regenerated scribe-output AST). Staging exactly:
- plugins/maestro/.claude-plugin/plugin.json (0.16.125 -> 0.16.126, above 358's 0.16.125)
- .claude/maestro.json (runtimeVersion stamp from the host refresh:runtime)

Verified after the host refresh: parity.test.ts, rerecord-plan-359, plan-357-forward-review, next-action-348, next-action-348-hooks, plan-reviewer-157, run-script, skill-read-358, skill-read-358-hooks: 9 files, 187 tests passed. Full verification left to the landing (`tested` next).

Proposed commit message:

```
chore(plugin): bump maestro to 0.16.126 above 358 (359)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```


## Merge turn: red-suite fix commit (on 6c784981)

`tested` on 6c784981 was RED: 2 failures (plugin and local copy) in human-review-gate-e2e.test.ts, a test pinning the old reset of the loop-back counter. Manager routed it as worker-broke, one fix attempt. Staging exactly:
- apps/maestro/test/core/human-review-gate-e2e.test.ts

Diff:

```diff
diff --git a/apps/maestro/test/core/human-review-gate-e2e.test.ts b/apps/maestro/test/core/human-review-gate-e2e.test.ts
index 06c15284..1d0bbca6 100644
--- a/apps/maestro/test/core/human-review-gate-e2e.test.ts
+++ b/apps/maestro/test/core/human-review-gate-e2e.test.ts
@@ -92,13 +92,15 @@ describe.each(Object.entries(SCRIPTS))("human review gate e2e (%s copy)", (_name
     expect(ask()).toBeNull();
   });
 
-  it("re-recording the plan resets the loop-back counter", () => {
+  // 359: a re-record keeps the loop-back count. Round = 1 + loopbacks + review stops done, so after one
+  // loop-back and a re-record (human review still pending, none done) the gate asks for round 2.
+  it("re-recording the plan keeps the loop-back counter (359)", () => {
     cli("plan", "human review");
     cli("plan-step", "human review", "pending");
     expect(planState().loopbacks).toBe(1);
     cli("plan", "human review");
-    expect(planState().loopbacks).toBeUndefined();
-    expect(ask()?.permissionDecisionReason).toContain(review(1));
+    expect(planState().loopbacks).toBe(1);
+    expect(ask()?.permissionDecisionReason).toContain(review(2));
   });
 
   it("a review file for another round does not satisfy the current one", () => {
```

Verified on this tree: human-review-gate-e2e + rerecord-plan-359: 31 passed; parity: 44 passed; typecheck passed; lint-file passed. Full verification: `tested` reruns after this commit.

Proposed commit message:

```
test(plan): re-recording keeps the loop-back counter in the review gate e2e (359)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```


## Merge stop (task-359 at d78237db70a37e120bf48f963696d802dce0918a)

Plan: merge task-359 (d78237db70a37e120bf48f963696d802dce0918a) into the default branch on the host (Docker worker: `merge` prints the host-side command). The branch contains the handed default-branch commit 8a1b8197.
Commits on the branch: f2a7be70 (the change), 93252cf4 (merge of 8a1b8197; conflicts only in the maestro-architecture skill stamp, set to 2.41, and its regenerated AST), 6c784981 (plugin 0.16.126 above 358's 0.16.125, runtimeVersion stamp), d78237db (human-review-gate-e2e test updated to the ticket: loop-back count kept).
Verified: `tested` --base 8a1b8197 on d78237db: `pnpm verify` exited 0, recorded GREEN (log /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261219T005532.log). Full verification green on it.
Host-run files changed (merge needs the user's recorded answer for this commit): .claude/scripts/lib/maestro-session.cjs, .claude/scripts/maestro-task-status.cjs, .claude/skills/maestro/SKILL.md, .claude/skills/maestro-architecture/SKILL.md, .claude/skills/task-queue/SKILL.md, .claude/maestro.json (runtimeVersion only).
