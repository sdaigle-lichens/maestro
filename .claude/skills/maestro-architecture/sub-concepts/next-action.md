# Next action from code (`348`)

After a hand-back the orchestrator's next action is computed, not looked up. Two writers only: the
`UserPromptSubmit` hook (`maestro-next-action.js`) and `maestro-task-status.cjs next`. The SubagentStop
hook settles nothing in the plan. Without the hook (an older runtime), run `next` after each hand-back.

| Line | Meaning |
| --- | --- |
| `NEXT:` | a fresh dispatch, or a `SendMessage` resume with the `deliver:` files to name |
| `STOP:` | a manager or human review stop |
| `RUN:` | a step a project script decides (the cold-review check, after the manager review); take the edge its label names |
| `WAIT:` | a parallel agent still running on a step that is next or earlier, or the agent of a kept off-plan target (`plan.off_plan_target`, `401`) |
| `ASK:` | no single route; ask the user |
| `NO PLAN:` | the session has no plan; the run is loud, never silent |

## The plan

- **Built in code.** `maestro-set-session-workflow.cjs` builds it from the recorded workflow's success path (`planForWorkflow`). An unknown workflow name is refused with the existing ones listed (no refusal when none are configured). Re-recording the same workflow keeps the plan; a real switch rebuilds it and says so.
- **`plan <labels...>` over an existing plan** (`359`, `rerecordPlan`): each step keeps the done or skipped status of its matching old step. The k-th copy of a label maps to the old k-th copy only when the label count is unchanged, otherwise it stays pending. A new label is pending, a dropped one is gone, the loop-back count is kept. A finished review stop reopens when an unfinished step now runs before it that did not before (new, ambiguous or moved).
- **`plan` refuses a `mark-task-done` label (`343`)**: that node is the `done` command, never a plan step. `done` and `plan-show` skip one left in an older plan.
- **`plan-step <label> done|skipped` prints the next-action line too (`395`)**, since a step the orchestrator finishes itself brings no report to the hook. `pending` prints none: a loop-back is routed by the report that asked for it.

## Settling a report

- **Once per run.** A run is keyed `<agent_id>@<run start ms>` in session.json `settled_runs`. A resume keeps its agent id but is a new run, so it advances the plan again; whichever hook runs first, a loop-back applies once. The stop hook reads `settled_runs` only to skip its own interim and issue writes for a settled run.
- **Read by envelope.** Report envelopes are matched by nesting depth, and quoted same-kind envelopes are removed first. A `task-notification`'s report is its `<result>` body only (`357`, `notificationResult`): a HANDOFF line quoted in its summary is never the hand-back, and a report ending `HANDOFF: <label></result>` routes on `<label>`. No `<result>` means no report. An unclosed envelope counts as cut: the hand-back is then read from the agent's transcript, else nothing is printed.
- **Never settled.** A review stop and a skill step are marked only by the model, never by a hook. An agent with no type, or one that is not a node of the recorded workflow, prints nothing and is not settled.
- **A workflow agent with no planned step (`401`)** (`@refactor`, `@backend` on the Tests workflow, a cold reviewer) is settled, blocking issues included, so an unrouted label prints `ASK:`. Its route starts from the first unfinished step, not from its own step:
  - an edge to a step at or before it resets from that step (a passed manager review stays passed);
  - an edge to a later step becomes `route_target` (skips listed, a review stop first);
  - `success` marks nothing; a success edge to an unfinished later step routes there, and one to an agent with no plan step becomes `plan.off_plan_target` (`453`: the Refactor workflow's cold review goes on to `@test`);
  - an edge to a node with no plan step is kept as `plan.off_plan_target`. The hook, `next` and `plan-step` all name it, `WAIT:` while that agent runs, until any report of that agent clears it (`advanceOffPlan`, `clearOffPlanTarget` in `plan.ts`).

## Loop-backs and forward edges

- A loop-back follows the edge's target and lists the pending steps it skips, so the model decides whether to rerun them. A passed `manager review` survives a hook-driven reset. A reopened build step may be marked `skipped` when the fix changed nothing it uses; a test, review, cold review, manager or human stop never is (`453`, `runtime routing`).
- **A conditional command runs as printed (`453`).** The cold-review label carries `node scripts/guard-diff-check.mjs` with no range (the fork point, uncommitted files counted), so the `RUN:` line is a runnable command. A builder off the recorded plan (the Refactor workflow's) runs it itself and picks between two plain labels, never the `, and` plus backticked command form reserved for the `RUN:` line.
- **A forward edge never passes over an unfinished `manager review` or `human review` (`357`):** the stop comes first and the edge's target after it, so `skips:` never names a review stop on a forward edge. `nextStepIndex` (`plan.ts`) and `currentReviewStop` (`human-review-gate.ts`) share this rule, so the printed route and the review gate agree.

## Instruction text by command

- **Stops (`373`).** Each stop's full text comes from `node .claude/scripts/maestro-task-status.cjs stop <name> [--full]` (`manager-review`, `human-review`, `approval`, `handoff-issues`, `blocked`, `question`), not from the template. Text: `stop-instructions.ts`; CLI: `plugin-entries/maestro-stop-instructions.ts`. The first call per run prints the whole text, later calls one reminder line; `--full` prints it again. `plan.stops_shown` records the stops printed and `plan.stops_task` their task, so a new `--task` prints in full again while step progress is kept. Mode-dependent wording comes from the worker's recorded launch settings, never the live `maestro.json`.
- **Runtime rules (`374`).** The container-only and host-only text of Step 2.3 and Step 8 comes from `node .claude/scripts/maestro-task-status.cjs runtime <part>`, one of `worker`, `freeform`, `routing`, `post-mortem`, `report` and `merge`. `worker` and `merge` hold the container-only and host-only text of Step 2.3 and Step 8; the other four hold the late steps' procedures, which the template leaves out. Chosen by `MAESTRO_WORKER_RUNTIME` (read only through `isContainerWorker` in `docker-worker.ts`, `407`). Stateless: the whole text on every call. A Docker worker's `report` text (`428`) sends no Step 6 report when an end skill commits: the landing skill reports once, after its commit. Text: `runtime-instructions.ts`; it rides the `maestro-stop-instructions` bundle.
