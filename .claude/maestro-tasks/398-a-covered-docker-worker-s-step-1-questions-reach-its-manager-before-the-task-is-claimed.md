# A covered Docker worker's Step 1 questions reach its manager before the task is claimed

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A Docker worker whose questions go to its epic manager is told so only after it claims its task (Step 2), but the project's start skills run in Step 1. Worker 394 therefore asked its confidence-check question as plain text in its own pane and waited over 25 minutes with nothing in the manager's inbox (post-mortem item p122). Checked in code: the Step 1 text says only to do what a start skill asks before the next step, and the worker-question hook skips every session that has no active task, so before the claim even a menu question (AskUserQuestion) goes to the user. The question command itself takes the task by name and needs no claim; worker-question-250-cli.test.ts already covers that.

Change plugin code, including the messages it prints, with tests:

1. One shared lookup of the worker's task and coverage, used by both the Step 1 text and the hook. The task comes from the task branch the launcher set (MAESTRO_WORKER_BRANCH), never from the current git branch, which a worker can change. Exactly one task file must match its number; no variable, no match or several matches mean the task cannot be established. Covered means what it means today for a claimed task: a containerized worker with manager_approval recorded at launch, on a task of a managed epic.

2. The orchestrator's Step 1 text. For a covered worker it also says that a question, stop or design choice from any start skill is filed for the manager and never left as text in the pane, with the real task file name and the full question and answer-check commands. It covers every start skill, so neither the confidence-check skill nor any skill of another plugin changes. Everyone else gets today's text byte for byte: a host session, an uncovered worker, a worker whose task cannot be established, and /to-maestro-tasks. When the project config is refused, coverage cannot be established, so Step 1 prints today's text. The script contract stays: exit 0, empty stderr, exactly one line.

3. The worker-question hook also handles a menu question asked before the claim. Three pre-claim states count: no session found, an empty session state, and a workflow set without a task. In each, a covered worker's question is refused in its pane and filed once for the manager, as after a claim. Only a task that cannot be established falls through to today's behaviour; once the task is established, a refused config still denies before anything is filed. The question of a host worker, an uncovered worker or a task in no managed epic is never routed. The existing hook test for a session outside a Maestro run stays unchanged: it holds when the launcher's variable is absent.

Out of scope: detecting a question left as plain text. The new text tells the worker not to do it, but nothing enforces it; the done report says this gap remains.

Generated plugin libs are rebuilt if their sources change. The project skills that describe Step 1, the question rule or the hook are updated. The plugin.json patch bump is done by whoever merges, and the host refresh of the mirrors is the user's step.

## Acceptance criteria

- [ ] For a covered Docker worker the Step 1 line names its real task file and the full question and answer-check commands (test)
- [ ] The Step 1 line is byte-identical to today's on the host, for an uncovered Docker worker, for a worker whose task cannot be established, with a refused config, and for /to-maestro-tasks in both runtimes (tests)
- [ ] The Step 1 script keeps exit 0, empty stderr and exactly one line in every degenerate case, in a Docker worker too (tests)
- [ ] A menu question asked by a covered worker before the claim is refused and filed exactly once for the manager in each of the three states: no session found, empty state, workflow set without a task (one hook test each)
- [ ] A pre-claim menu question of a host worker, an uncovered worker or a task in no managed epic still reaches the user (tests), and the existing test for a session outside a Maestro run passes unchanged
- [ ] The task is taken from MAESTRO_WORKER_BRANCH, not the current git branch; zero or several matching task files count as not established (tests)
- [ ] With the task established and the config refused, the hook denies and files nothing (test)
- [ ] After a pre-claim question is answered with the manager's answer command, which edits the task file, the container worker completes claim, set-session-workflow --task and worktree without a relaunch with --resume (test)
- [ ] The done report states that questions left as plain text are still not enforced

## Touched surfaces

- plugins/maestro/scripts/maestro-step1-gates.cjs, plugins/maestro/scripts/maestro-worker-question-gate.js and their .claude/scripts mirrors
- apps/maestro/src/core/worker-question-gate.ts; apps/maestro/src/core/epics.ts only if needed (then merge after 394, which changes its launch code)
- plugins/maestro/scripts/maestro-task-status.cjs, only if the relaunch criterion fails without it
- plugins/maestro/scripts/lib/*.cjs (generated)
- apps/maestro/test/core/skill-lists-scripts.test.ts, install.test.ts, worker-question-gate-250-hook.test.ts and the other question-gate tests
- .claude/skills/maestro-architecture/, .claude/skills/workers-and-landing/, .claude/skills/task-queue/, .claude/skills/guard-design/ (docs; shared with 395, the reason for the blocker)
- plugins/maestro/.claude-plugin/plugin.json (version; whoever merges bumps)
- Guarded files are touched (guarded-files.txt), so the change gets the cold review
- 394: parallel OK, any merge order unless this task changes epics.ts, then after 394

## Blocked by

- `395-the-orchestrator-takes-the-cold-review-step-after-the-manager-review-and-a-malformed-hand-off-label-is-caught.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q069 (2026-12-22T18:46:45.247Z)

Question:

> Task 398's plugin changes are finished and reviewed. Before the commit stop (land-the-task step 5), the host refresh of the .claude/scripts mirrors must run on the HOST. Please relay this exact command to the user:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-398 refresh:runtime
>
> It refreshes the task worktree's mirrors, not the main checkout. Please answer once it has run, including its output or exit code. I will then re-run the parity test and the affected tests, and after that ask for the commit approval.
>
> If unanswered: I wait. Without the refresh, parity.test.ts keeps its 2 mirror failures and the commit would carry stale mirrors.

Answer:

> The user ran the refresh in your worktree. I have not seen its output or exit code, but the result is on disk: .claude/scripts/lib/maestro-epic.cjs, maestro-step1-gates.cjs and maestro-worker-question-gate.cjs are byte-identical to their plugin sources. It also changed .claude/maestro.json, only runtimeVersion from 0.16.150 to 0.16.151, which is the refresh's own stamp.
>
> Re-run the parity test and the affected tests now. If parity is not green, say which asset fails instead of asking for the commit. If it is green, ask for the commit approval for your branch's commit, naming what was run and its result.
