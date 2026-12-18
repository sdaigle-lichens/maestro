# 338 manager review: direction brief (round 1)

## Goal
Cut model turns in the plugin, the worker-to-manager relay first, without losing any approval, fail-closed check or the rule that an event is never an instruction. A ranked candidate list came first (notes/338-candidates.md), revised after a plan-reviewer pass (notes/338-plan-review.md, 14 findings) and decided item by item by the user on 2026-12-18 in this session.

## Decisions (the user's)
- Build: P0 pane safety on deliverToWorker; #7 `reports` prints short entry bodies from the file; 1a `approval-request --file`; 4a under manager_approval the worker runs approval-request directly; 4b `approve` types its decision into the Docker pane; 1c the manager trusts the recording hook's ACCEPTED line, else runs approval-check; #3 `review-verdict --note` for redirect/escalate; #5 no ack reply for a done report (blocked keeps its reply); O1 fresh `of` instead of the approval check outside an epic; #2 the worker-question hook files the question itself (no description filter, plus a template line: the worker writes its default and each option's trade-off, which fits manager_plain_questions).
- Deferred to task 341 (yours, r049): 1b, #6, O2, O4, O5, plus checking the next runs' post-mortems for snags.
- Rejected: hops that are a real decision or user hop, O3, O6, O7.

## Deviations
- 4b: `approval-escalate` does not type anything (the user's answer arrives later through the recording hook); telling the worker after an escalation stays manual until 1b (task 341).
- 4a's planned REJECTED short-cut in approval-request dropped: existing 194 tests show a worker re-requests after a rejection at the same commit.
- `--note` required only for a new redirect/escalate recorded on the host; the worker's confirming re-run needs none.
- `answer-check` gained `--id` for a worker with two open questions.
- Known gaps (#2): if filing fails part-way through a multi-question call, the earlier ones stay filed and today's refusal is shown; re-asking after that refusal files a duplicate.

## Touches
apps/maestro/src/core: worker-delivery.ts, epics.ts, manager-approval.ts, worker-question-gate.ts, new worker-question-filing.ts, plugin-entries/maestro-epic.ts. plugins/maestro/scripts: maestro-epic.cjs, maestro-human-review-gate.js (success line now starts ACCEPTED:), maestro-worker-question-gate.js, lib/maestro-epic.cjs (regenerated). plugins/maestro/templates/maestro/SKILL.md, plugins/maestro/skills/maestro-manager/SKILL.md, .claude/skills/workers-and-landing/SKILL.md:42. plugin.json 0.16.116 (patch). 4 existing tests adapted.

## Sibling impact
Every epic's relay: managers and workers on the new plugin use `--note`, `--file`, `answer-check --id`, the ACCEPTED line, and no longer get a done-report ack. A worker on an older plugin keeps today's commands. The .claude/scripts mirrors need the host's `pnpm refresh:runtime` before the commit.

## Questions
None. Direction check only. Uncommitted on task-338 (base 262acdc9); typecheck green; 65 affected test files: 1,616 passed, 0 failed, 3 skipped; parity waits for the host refresh. Full verification left to the landing.


## Proposed commit (commit stop)

Commit on `task-338` (base 262acdc9d9a605ae5bcc55abc7f2c295c2ef5d80), staging these paths only:

```
M .claude/maestro.json
 M .claude/scripts/lib/maestro-epic.cjs
 M .claude/scripts/maestro-epic.cjs
 M .claude/scripts/maestro-human-review-gate.cjs
 M .claude/scripts/maestro-worker-question-gate.cjs
 M .claude/skills/guard-design/SKILL.md
 M .claude/skills/maestro-architecture/SKILL.md
 M .claude/skills/maestro/SKILL.md
 M .claude/skills/workers-and-landing/SKILL.md
 M apps/maestro/src/core/epics.ts
 M apps/maestro/src/core/manager-approval.ts
 M apps/maestro/src/core/plugin-entries/maestro-epic.ts
 M apps/maestro/src/core/worker-delivery.ts
 M apps/maestro/src/core/worker-question-gate.ts
 M apps/maestro/test/core/epic-inbox-ids-173.test.ts
 M apps/maestro/test/core/landing-guards-173-nested.test.ts
 M apps/maestro/test/core/manager-review-protocol.test.ts
 M apps/maestro/test/core/worker-question-gate-250-hook.test.ts
 M plugins/maestro/.claude-plugin/plugin.json
 M plugins/maestro/scripts/lib/maestro-epic.cjs
 M plugins/maestro/scripts/maestro-epic.cjs
 M plugins/maestro/scripts/maestro-human-review-gate.js
 M plugins/maestro/scripts/maestro-worker-question-gate.js
 M plugins/maestro/skills/maestro-manager/SKILL.md
 M plugins/maestro/templates/maestro/SKILL.md
 M scribe-output/guard-design.ast.json
 M scribe-output/maestro-architecture.ast.json
 M scribe-output/workers-and-landing.ast.json
?? .claude/maestro-tasks/notes/338-candidates.md
?? .claude/maestro-tasks/notes/338-followup-request.md
?? .claude/maestro-tasks/notes/338-plan-review.md
?? apps/maestro/src/core/worker-question-filing.ts
?? apps/maestro/test/core/relay-338-hooks.test.ts
?? apps/maestro/test/core/relay-338.test.ts
```

Message:

```
feat(maestro): cut model turns from the worker-manager relay (task 338)

- deliverToWorker refuses a finished, own or foreign pane and names none (P0)
- reports prints short bodies inline (#7); approval-request carries --file (1a)
- approve types its decision into the worker pane (4a); verdict carries --note (4b)
- human-review gate line starts ACCEPTED:/REJECTED: (1c); answer-check --id (#3)
- worker question gate files each question for the manager (#2)
- template and manager skill trimmed to match (#5, O1); plugin 0.16.116
- ranked candidate list, plan review and follow-up (task 341) in notes/

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Verified (before commit)

- Typecheck green; lint-file and format-file clean on changed files.
- Affected tests: 1,181 passed, 3 skipped (38 files); @test round 2: 52/52 relay-338; @reviewer: 322 passed (18 files).
- After the host's `pnpm refresh:runtime`: parity + relay-338 + relay-338-hooks, 96/96 green.
- full verification left to the landing (the merge turn's `tested` run).
- Version rule: every plugins/maestro change bumps plugin.json; set to 0.16.116 (patch) here, host re-checks against the default branch in the merge turn.


## Proposed commit 2 (commit stop, on 7c1055527d7df4f82fe7fb6fb7421201f7d536e1)

Fixes from the plan-reviewer's code review, option A chosen by the user (B1, S1, S2; the rest go to task 341a). Staging these paths only:

```
M .claude/scripts/lib/maestro-epic.cjs
 M .claude/scripts/maestro-epic.cjs
 M .claude/scripts/maestro-human-review-gate.cjs
 M .claude/skills/guard-design/SKILL.md
 M .claude/skills/maestro-architecture/SKILL.md
 M .claude/skills/maestro/SKILL.md
 M apps/maestro/src/core/epics.ts
 M apps/maestro/test/core/relay-338-hooks.test.ts
 M apps/maestro/test/core/relay-338.test.ts
 M plugins/maestro/scripts/lib/maestro-epic.cjs
 M plugins/maestro/scripts/maestro-epic.cjs
 M plugins/maestro/scripts/maestro-human-review-gate.js
 M plugins/maestro/skills/maestro-manager/SKILL.md
 M plugins/maestro/templates/maestro/SKILL.md
```

Message:

```
fix(maestro): rejection notice, recorded-line prefix and absolute review path (task 338)

- approval-request after a recorded rejection says it is the previous
  round's decision and the worker waits; it never asks again (B1)
- human-review gate line starts RECORDED (approved|rejected): (S1)
- approval-request --file stores the absolute path (S2)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Verified (before commit 2)

- After the host's second `pnpm refresh:runtime`: parity + relay-338 + relay-338-hooks + manager-review-protocol, 141/141 green.
- typecheck, Prettier check and lint green (@backend's run).
- full verification left to the landing.


## Merge turn: commit approval (on ce647946affd09b7d431644c902fa7899ab71eb4)

The manager handed base 449b66b881aedb46e1bd8f0214222fa0abe11922. This stop covers the merge-turn commit: exactly `git -C /Users/samueldaigle/Documents/gits/maestro-task-338 merge 449b66b881aedb46e1bd8f0214222fa0abe11922` (and `git commit` on a conflict, resolved in the worktree). Branch tip ce647946affd09b7d431644c902fa7899ab71eb4: the relay cuts (7c105552) and the B1/S1/S2 fixes (ce647946), both already approved and committed. Then `tested --base 449b66b8` runs the full suite.


## Merge plan (merge stop, on bab2a08fa802ef29119ccfe57ea71f6991ba1a4b)

- Merge-turn commit bab2a08fa802ef29119ccfe57ea71f6991ba1a4b: merged base 449b66b881aedb46e1bd8f0214222fa0abe11922 into task-338 (relay cuts 7c105552 + fixes ce647946).
- Conflict: only the generated scribe-output/guard-design.ast.json and maestro-architecture.ast.json; resolved by re-running code-graph extract on the merged SKILL.md files (each snapshot's body now equals its SKILL.md). No hand-merged text.
- plugin.json: 0.16.116 (main holds 0.16.115), per the manager's version note.
- Full verification: `tested --base 449b66b8` ran `pnpm verify` on bab2a08fa802ef29119ccfe57ea71f6991ba1a4b: VERIFY PASSED, recorded GREEN (log: .claude/logs/verify-20261218T030805.log). full verification green on it.
- Host-run files changed (.claude/scripts/**, .claude/skills/**, .claude/maestro.json): the merge needs the user's host-run-change answer.
- The host runs the docker-merge command `maestro-task-status.cjs merge` prints; no project command runs on the host.
