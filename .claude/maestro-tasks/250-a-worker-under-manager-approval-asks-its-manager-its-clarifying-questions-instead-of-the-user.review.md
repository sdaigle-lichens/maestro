# Manager review: task 250

## Goal
A covered Docker worker (manager_approval, docker runtime, manager recorded) sends every non-approval question to the epic manager as a new inbox entry kind (qNNN) via `maestro-epic.cjs question --file`, waits for the [manager message] reply, confirms it with `answer-check`, and finds the answer in the task file's `## Manager answers` section after a resume. A PreToolUse hook refuses a non-approval AskUserQuestion in a covered worker and names the commands.

## Deviations
- No new hook event: the gate hook is a second PreToolUse hook on AskUserQuestion, so the plugin version is a patch bump (0.16.24 -> 0.16.25).
- No tests were written by @backend; @test owns them (next step).
- Mirrors and rendered orchestrator STEPS are stale until the host runs `pnpm refresh:runtime`.

## Decisions
- `question` writes the question from a file; `answer` is host-only and types a [manager message] line into the worker pane; `answer-check` exits 3 while waiting, 4 when no question exists.
- Coverage test (questionsGoToManager): docker runtime, manager-judges route, epic and manager recorded.
- The gate hook fails open, so the review gate still guards approvals; review stops, Commit/Merge prompts and marked escalations are allowed.
- Unroutable HANDOFF label and `blocked` verdict go to the manager in a covered worker (orchestrator template text).
- The manager skill gets a "A worker's question" section: answers from EPIC.md, the ticket and sibling results; escalates to the user only for the existing escalation reasons or an unsettled question; an answer is never an approval.

## Touches
apps/maestro/src/core/epics.ts, worker-delivery.ts, worker-question-gate.ts, hook-registrations.ts, install.ts, plugin-entries/maestro-epic.ts; plugins/maestro: scripts/maestro-epic.cjs, maestro-worker-question-gate.js, maestro-epic-channel.cjs, maestro-install.js, hooks/hooks.json, templates/maestro/SKILL.md, skills/maestro-manager/SKILL.md, plugin.json, scripts/lib/maestro-epic.cjs (generated).

## Sibling impact
maestro-manager/SKILL.md and the orchestrator template are shared with 248, 249 and 247; this task merges after 249 and before 247, so later rebases touch the same sections.

## Questions
None.
