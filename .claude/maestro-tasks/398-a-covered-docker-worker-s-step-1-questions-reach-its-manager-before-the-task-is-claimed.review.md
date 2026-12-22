# Manager review — task 398, round 1 (direction brief)

## Goal
Make a covered Docker worker's Step 1 (start-skill) questions reach its epic manager before the task is claimed. Do it with one shared lookup of the task and its coverage, used by the Step 1 text and by the worker-question hook.

## Deviations
- None from the ticket's scope. `epics.ts` is unchanged, so there is no merge-order constraint with 394. `maestro-task-status.cjs` is unchanged, because the relaunch criterion holds without it (a test proves it).
- @backend also wrote the ticket's tests (new `worker-question-398.test.ts`, 13 tests). @test still runs next.

## Decisions
- The task comes only from `MAESTRO_WORKER_BRANCH=task-NNN`. Exactly one `NNN-*.md` must match, and review files don't count. Zero or several matches mean the task is not established, and today's behaviour applies.
- Coverage has four results: host, not established, config refused, or known (covered or not, as `questionsGoToManager` decides today).
- The Step 1 line adds one rule for a covered worker, naming the real task file and the full `question` and `answer-check` commands. Every other case prints today's line byte for byte.
- A covered worker with no start skills configured gets today's line, since nothing in Step 1 can ask then.
- Hook before the claim, in all three states (no session, empty state, workflow without a task):
  - A covered worker's question is denied and filed once.
  - With a refused config, the hook denies and files nothing.
  - A question from a host worker, an uncovered worker or a task outside a managed epic is allowed through.
  - If the hook fails, the question is still allowed through.
- Questions left as plain text are still not enforced (out of scope; the done report will say so).

## Touches
- New: `apps/maestro/src/core/worker-coverage.ts` (added to `guard-design/guarded-files.txt`, so the change gets the cold review).
- `apps/maestro/src/core/worker-question-gate.ts`, `plugin-entries/maestro-epic.ts` → `plugins/maestro/scripts/lib/maestro-epic.cjs` (regenerated).
- `plugins/maestro/scripts/maestro-step1-gates.cjs`, `plugins/maestro/scripts/maestro-worker-question-gate.js`.
- Test: `apps/maestro/test/core/worker-question-398.test.ts`.
- Skill docs: left to @scribe.

## Sibling impact
- `parity.test.ts` fails twice until the host runs `pnpm refresh:runtime` (mirrors). This is expected and is the host's step.
- `plugin.json` is not bumped: whoever merges does that.

## Questions
- None.

## Commit request (land-the-task step 2)

The base and current HEAD are ef26e62fea45efbebeea33bd7a6b9362d5a508bc. The commit goes on branch task-398 in /Users/samueldaigle/Documents/gits/maestro-task-398.

Staged by path: every file in `git status --short`, 20 in all:
- the code and test files from Touches
- the regenerated lib
- the five skill docs and `guarded-files.txt`
- the host refresh's `.claude/scripts` mirrors and the `.claude/maestro.json` runtimeVersion stamp (0.16.150 → 0.16.151)
- the `scribe-output/*.ast.json` files from extract and apply

Note: this touches `.claude/skills/**`, `.claude/scripts/**` and `.claude/maestro.json`, so the merge stop is a host-run change.

## Verified
- The commit is not made yet: this is the working tree at ef26e62fea45efbebeea33bd7a6b9362d5a508bc, with the host refresh applied.
- Type check: `pnpm --filter maestro typecheck` exited 0.
- Tests: 9 files and 263 tests passed, 0 failed. The files were parity, worker-question-398, worker-question-gate-250-hook, worker-question-250-cli, worker-question-250, skill-lists-scripts, relay-338-hooks, install and session-question.
- Lint and Prettier passed in the @reviewer step.
- The full verification is left to the landing (the `tested` run of the merge turn).
- The plugin.json patch bump is left to the merge turn.

Proposed message:

```
feat(maestro): route a covered Docker worker's Step 1 questions to its manager before the claim (398)

One shared lookup (worker-coverage.ts) takes the task from MAESTRO_WORKER_BRANCH and decides
coverage. The Step 1 line of a covered worker adds the manager-question rule with the real task
file and the question/answer-check commands; every other line is unchanged. The worker-question
hook refuses and files a covered worker's menu question before the claim (no session, empty
state, workflow without a task); a refused config denies before filing. Questions left as plain
text are still not enforced.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge turn: commit request for d5e263e7bab0817d43b75466c6a315e27058e560

The branch's current commit is d5e263e7 (the commit approved at ef26e62f). The manager handed over 7a35486daf4884d3d9bab778d02a9111925e37fc. This approval covers:
- the merge of that commit with `git -C /Users/samueldaigle/Documents/gits/maestro-task-398 merge 7a35486daf4884d3d9bab778d02a9111925e37fc`
- a conflict-resolution commit, if one is needed

Verified on d5e263e7: typecheck exit 0; 9 test files, 263 passed. Full verification left to the landing (the `tested` run that follows this merge).

## Merge request: task-398 at f0e78e2a2145ddef480b44357459a689b53e8c2b

- Branch tip f0e78e2a2145ddef480b44357459a689b53e8c2b is the merge of 7a35486daf4884d3d9bab778d02a9111925e37fc into d5e263e7.
- The merge had two conflicts, both in generated files: scribe-output/maestro-architecture.ast.json and scribe-output/workers-and-landing.ast.json. They were rebuilt with `code-graph extract` + `apply` from the merged SKILL.md files, not hand-merged.
- Verified on it: `tested --base 7a35486d…` ran `pnpm verify`, which exited 0. VERIFY PASSED, recorded GREEN. **Full verification green on it.**
- Version rule (CLAUDE.md, plugin-publishing.md): every change under plugins/maestro bumps `plugins/maestro/.claude-plugin/plugin.json`. This one is a **patch** bump, because the published surface did not grow. Apply it on the host from the default branch's current version; this container does not bump it.
- Host-run change: the branch touches .claude/skills/**, .claude/scripts/** and .claude/maestro.json, so the merge needs the user's recorded answer.
