# Review gate and manager review

## Review gate (`130`, `132`)

`maestro-human-review-gate.js` (`PreToolUse`, matcher `AskUserQuestion|SendMessage`; logic `core/human-review-gate.ts`, in the `maestro-session` bundle) gates both review stops. The current step is the first unfinished step of `plan` in `session.json`. The review file is `.claude/maestro-tasks/<task>.review.md` for round 1 and `<task>.review-N.md` after that. Round = 1 + `plan.loopbacks` + review stops (human or manager) already done (`currentReviewStop`); `plan-step <label> pending` increments `plan.loopbacks` for any loop-back, not only one at a review.

| Stop | Denied until the round's review file exists | File sections |
| --- | --- | --- |
| `human review` | `AskUserQuestion` | `## Changed`, `## Did`, `## Deviations from the ticket`, on a re-review `## Corrections since the last round` |
| `manager review` | `AskUserQuestion` (escalation, fallback) and a `SendMessage` whose `to` (minus a trailing `[ref]`) is the active task's epic manager | the direction brief (below) |

- **In a containerized worker, or with `approvals_in_manager`**, it also denies the question and says whether an approval record covers the stop.
- **Fails closed (`190`).** A session whose state records none of `workflow`, `active_task` or `plan` is not in a run and is never gated. A session in a run is asked (`permissionDecision: "ask"`, the user decides) when the gate cannot tell whether a stop applies: no plan, a plan with no step list, a review stop with no `active_task`, an unknown manager, unreadable state, a dangling worktree pointer, or the gate's own failure in a Maestro project.
- **Manager name.** The hook lazily requires `./lib/maestro-epic.cjs` (`epicOfTask`, `readEpicState`). No epic or no recorded manager leaves `SendMessage` ungated. A missing bundle (older install) is an "unknown" manager, which asks while the review file is missing.
- **Which project.** `gate-project.ts` is the one project-root walk, shared with `session-name.ts` and `hook-arbitration.ts`. Gates read every candidate root, so a hook fired from any folder in the checkout or a task worktree finds the session. The review file is accepted in the tasks dir of the session's checkout, the state's checkout or the main checkout.
- **Matcher change.** An install moves a gate registered under the old `AskUserQuestion` matcher (`updateHookMatchers`, both installers), since `addMissingHooks` keys on event + script and would keep the old one.

## Manager review (`132`)

A `manager review` step runs as a human review only on escalation or fallback. The worker (orchestrator template Step 3):

1. **Fallback check.** The stop becomes a `human review`, with the brief as its review file, when:
   - there is no `active_task`;
   - `maestro-epic.cjs of` prints nothing and exits 0 (no epic), or exits non-zero after one retry (`303`: the tracker is missing, unparseable, or does not list the task). The brief's `## Fallback to human review` then quotes its stderr line and says the tracker could not be read, never "no epic";
   - the named manager is not live in `ListAgents` (host workers only; `176`), or the send fails;
   - `review-request` prints the fallback (no epic, or no manager recorded).

   A refused call (denied, never ran) is not a fallback: retry once, then stop and tell the user.
   Before the request (`453`): a choice in the work that contradicts the ticket's text, accepted by neither the manager nor the user, goes back to the builder that made it, to be built as written; a choice the ticket does not settle stays in `## Deviations`, and one the user or manager must decide is still asked.
2. **Brief.** The round's review file as a short direction brief: `## Goal`, `## Deviations`, `## Decisions`, `## Touches` (by name, never a diff), `## Sibling impact`, `## Questions`. No commit or suite result (`150`): the test and reviewer steps own that. On the fallback and escalation paths add `## Verified`. A re-request after a redirect opens with `Round <N>` and quotes the redirect note, each point with how it was addressed; that round checks only that.
3. **Request.** `maestro-epic.cjs review-request --task <t> --file <f>` refuses a file that does not exist or is not that task's review file, logs a `review` inbox entry `mNNN` with its `round` (the ticket's request count + 1), and prints the ONE `SendMessage` line for the manager. The same file again while it waits is a re-send, not a new round. `show`/`reports` list it until a verdict exists or a newer request for the ticket supersedes it; `ack` refuses an `mNNN`.
4. **Verdict.** `maestro-epic.cjs review-verdict --task <t> <on-track|redirect|escalate>`, run by the manager when it decides and by the worker on the reply; the second caller gets the recorded verdict back ("already recorded"). It logs a `verdict` entry with `verdict` and `effective`. A containerized worker only **confirms**, whatever the age of its view: it gets the host's recorded verdict and note for the latest request back, and with none recorded it refuses and writes nothing. A differing verdict is reported as `mismatch`, against the recorded raw verdict.

| Effective verdict | Worker does |
| --- | --- |
| `on-track` | `plan-step "manager review" done`, continues the success path. Exception (`346`): a condition edge labelled `on-track, and <command>` runs that command on the first pass and is followed only when it prints the named output (the Backend workflow's cold review, `scripts/guard-diff-check.mjs`) |
| `redirect` | follows `manager requested direction change` to the producing agent with the note (which repeats the direction the manager added to the task file); the stop stays unfinished, so it re-runs as the next round. No such edge → `escalate` |
| `escalate` | a `human review` inline at this stop, the manager's note added to the summary |

- **Late verdict (`196`).** When the worker fell back for lack of a live manager and the manager records a verdict for that stop afterwards, the verdict replaces the pending review and the success path continues on it. The brief's `## Fallback to human review` says whether the verdict id (`mNNN`) or the user's answer decided the stop. Who may decide is unchanged.
- **The 1-redirect cap counts per ticket, not `plan.loopbacks`** (`MANAGER_REDIRECT_CAP` in `epics.ts`; `reviewHistory` counts `verdict` entries whose `effective` is `redirect`). With 1 recorded, the next redirect is logged `effective: "escalate"`, `capped: true`.
- **The manager manages (`150`).** It never reads the diff or code and never writes the implementation, except a small fix it makes itself in the main checkout (`plugins/maestro/skills/maestro-manager/references/small-fixes.md`). It redirects only for work contradicting the ticket, an epic decision or a sibling ticket, never for style, tests, lint, commits or correctness, and records any direction in the task file.
- **A loop-back from a test or reviewer step does not reopen the check.** `plan-step <label> pending` (`planStepCommand` in `maestro-task-status.cjs`) resets every later step except a `manager review` already done and after the target; a stop named as the target still resets.

Code: `writeReviewRequest`, `recordReviewVerdict`, `reviewHistory` in `src/core/epics.ts` (the `maestro-epic` bundle).

## Test results at a review

- **No human review or reviewer round approves work with a known failing test (`145`).** The manager review is exempt (`150`): it checks direction only.
- **One full verification, at the landing (`298`).** While a task is built, reviewed, corrected and committed, agents run the type check and the affected tests only. The human review file's `## Verified` and the Step 6 epic report name the commit, what was run on it and the result, and say `full verification green on it` or `full verification left to the landing`. Not run yet is not red and is never written as green. Before a later test step only, failing tests the builder listed with a reason are expected failures (`453`): the run is reported not green, never affected-green, so under manager approval the manager escalates it and the user decides. Manager approvals: `--suite affected-green` settles the commit and human-review stops, the merge stop takes only `green` (`approvableSuite`, `manager-approval.ts`). Where the one run happens: `task-queue`'s landing sub-concept.
