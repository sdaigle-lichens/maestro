# Report r308: 398-a-covered-docker-worker-s-step-1-questions-reach-its-manager-before-the-task-is-claimed.md

- Task: 398-a-covered-docker-worker-s-step-1-questions-reach-its-manager-before-the-task-is-claimed.md
- Written: 2026-12-22T18:51:27.699Z
- From session: token-saving-398

Outcome: task 398 is done and committed on task-398 as d5e263e7bab0817d43b75466c6a315e27058e560 (20 files). A covered Docker worker's Step 1 and menu questions now reach its manager before the task is claimed.

Commit d5e263e7. Run on it, after the host refresh:
- pnpm --filter maestro typecheck: exit 0
- vitest: 9 files, 263 passed, 0 failed. The files were parity, worker-question-398, worker-question-gate-250-hook, worker-question-250-cli, worker-question-250, skill-lists-scripts, relay-338-hooks, install and session-question.
- just check and just lint passed in the @reviewer step.
Full verification left to the landing (the tested run of the merge turn).

Path: @backend, then manager review m050 (on-track), then @reviewer-cold (guard-diff-check printed cold-review), then @test, @reviewer and @scribe. All passed, with no handoff issues.

What changed:
- A shared lookup, apps/maestro/src/core/worker-coverage.ts, takes the task from MAESTRO_WORKER_BRANCH, never from git. Exactly one NNN-*.md file must match.
- Step 1 (maestro-step1-gates.cjs) adds the manager-question rule for a covered worker, naming the real task file and the question and answer-check commands. Every other case keeps today's line byte for byte.
- The hook (maestro-worker-question-gate.js) refuses a covered worker's question before the claim and files it once, in all three states. A refused config denies before anything is filed.
- epics.ts and maestro-task-status.cjs are unchanged, so there is no ordering constraint with 394. A test covers the relaunch criterion.
- The skill docs are updated (maestro-architecture, workers-and-landing, task-queue). guarded-files.txt lists worker-coverage.ts.

Known gap: questions left as plain text in the pane are still NOT enforced. This was out of scope; the new Step 1 text tells the worker not to do it, but nothing checks.

Findings (non-blocking):
- The new tests were not shown to fail with the fix reverted.
- The Step 1 note is inserted before the text " Then continue to Step 2."; a wording change would drop it silently, and only one test would catch it.
- maestro-step1-gates.cjs now loads the maestro-epic.cjs bundle on every run that has start skills.
- The hook continues with no session id instead of exiting. It is gated by the container check and an established task, so it is harmless.

For the merge turn:
- plugins/maestro/.claude-plugin/plugin.json needs a patch bump (the project's version rule: every plugins/ change bumps it; patch, because the published surface did not grow).
- The branch changes host-run files (.claude/skills/**, .claude/scripts/**, .claude/maestro.json), so the merge needs the user's recorded answer.

Post-mortem: clean session, nothing recorded.

Suggested ticket: catch a question left as plain text in the pane (the remaining gap).
