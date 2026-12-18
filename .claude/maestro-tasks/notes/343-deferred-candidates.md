# 343: the deferred relay cuts, ranked

Evidence is from `343-relay-evaluation.md` (Part 1). Item definitions are in `338-candidates.md`;
the corrections carried from the plan review are marked **(plan review)**.

| Rank | Item | Recommendation | Saves |
| --- | --- | --- | --- |
| 1 | O5, narrowed to the p019 fix | **Build** | 1 refused `done` and its recovery, seen 4 times |
| 2 | 1b | Don't build | about 1 manager call per user-answered stop |
| 3 | O4 | Don't build (probe first if wanted later) | 1 turn per agent step, unproven |
| 4 | #6 | Don't build | 1 duplicate per host-worker message; no host worker ran |
| 5 | O2 | Don't build | 1 turn per `excluded` call |

## 1. O5, narrowed: a non-agent plan step never blocks `done` (build)

- **What it builds.** The p019 part only **(plan review)**: a non-agent plan step such as
  `mark-task-done` is never auto-marked and never blocks `done`. The simplest safe form: `plan` refuses
  to record a `mark-task-done` step, with a line saying `done` is that step. `done` keeps its refusal for
  every real step.
  - Prefer refusing at `plan` over `done` skipping the step: the human-review gate
    (`apps/maestro/src/core/human-review-gate.ts`) reads "the current step" as the first unfinished plan
    step, so a pending `mark-task-done` left in the plan is still read there.
  - The auto-mark part of O5 (mark each agent step done after its handoff) is left out. If it is ever
    built, a FAIL or an interim stop is never marked done (the ticket's test).
- **Evidence for.** Four refusals of the first `done` from this exact slip: token-saving p009 (278), p019
  (338); manager-sidebar p005 (268), p008 (269, plus a wrong label giving NO ROUTE). Each cost a refused
  `done`, a `plan-step` fix and a second `done`.
- **Evidence against.** None found. The cause is in the template
  (`plugins/maestro/templates/maestro/SKILL.md`, lines 57 and 61): it adds a `mark-task-done` TaskCreate
  node and then says to record "the path" with `plan`, never saying that node stays out of the plan. A
  template line saying so is a cheaper half-fix, but a refusal in `plan` holds even when the line is
  missed.
- **Cost.** `plugins/maestro/scripts/maestro-task-status.cjs` (`plan` command near line 4439;
  `done`'s refusal near 4358 unchanged), its `.claude/scripts/` mirror via `pnpm refresh:runtime`, one
  test (`plan` with a `mark-task-done` step is refused and records nothing; `done` still refuses a real
  unfinished step), plugin patch bump, parity test. No lib rebuild (the script is hand-written).
- **Risk.** Low. It only refuses one label at record time. A project with a real agent step named
  `mark-task-done` would be refused (none exists; the name is the template's).

## 2. 1b: the recording hook types the "answer recorded" line itself (don't build)

- **What it builds.** After a user's escalation answer is recorded, `maestro-human-review-gate.js`
  (PostToolUse in the manager session) types the `[manager message]` line into the Docker worker's pane,
  so the manager does not.
- **Evidence for.** None of need. 1c already made this one manager call: the hook's `RECORDED
  (approved|rejected):` line is the check, and the manager tells the worker at once. Records show it fast:
  267 commit 14:11:39 then ack 14:11:44; 268 14:49:58 then 14:50:02; 269 16:15:00 then 16:15:03.
- **Evidence against.** It saves about one manager call per user-answered stop (two per task seen:
  commit and merge). No rejection has happened, so the risky branch (a rejection must never type approval
  text) has no field evidence either way.
- **Re-check against 269 (plan review).** 269 landed app buttons that press digit keys in the
  **manager's** pane (`1` Approve, `2` Reject, no Enter; `esc` denies a permission prompt). 1b types into
  the **worker's** pane, so the two do not share a pane. The new risk is the worker's side: a worker pane
  showing a menu takes a digit at once, so a typed line must never start with a digit and must not be
  typed while that pane is `blocked`. Whether P0's checks look at `agent_status` is not verified here.
- **Cost.** A herdr spawn in `plugins/maestro/scripts/maestro-human-review-gate.js` (today it spawns
  only `git`, line 81), an entry in the spawn allow-list of `apps/maestro/test/isolation.test.ts`, P0's
  checks reused from the recording hook, a test that a rejection types "rejected, run approval-check" and
  never "approved", patch bump, libs, parity.
- **Risk.** Medium-high. It puts a pane write inside the hook that signs approval records (guard-design
  surface), for a saving of one call.

## 3. O4: `handoff-issues` runs by itself after each subagent (don't build; probe first if wanted)

- **What it builds.** A SubagentStop hook prints `handoff-issues` output instead of the orchestrator
  running it after each agent step (template around lines 111-116).
- **Evidence for.** Not measured: the records do not show orchestrator turns. 1 turn per agent step in
  theory.
- **Evidence against.** No post-mortem names this call as a cost. It depends on SubagentStop output
  reaching the orchestrator, which is unproven: if it does not, flagged handoffs go unseen.
- **Cost.** A probe first (throwaway HOME), then a hook script added to the existing SubagentStop entry
  of `plugins/maestro/hooks/hooks.json` (no new hook event: patch bump), template text, a test.
- **Risk.** Medium: a silent miss of a handoff issue if the probe's result does not hold in every session.

## 4. #6: drop the host worker's second-path SendMessage (don't build)

- **What it builds.** A host worker stops sending the extra `SendMessage` line when the manager's
  doorbell is proven to work.
- **Correction carried (plan review).** "Proven" needs a new record **built and written by the receiving
  manager** when its test event arrives. A test event that was sent but not received never counts. Today
  `maestro-epic-channel.cjs` sends the test event and keeps no record.
- **Evidence for.** None: no host worker ran after 338 (Part 1), so no duplicate was seen.
- **Evidence against.** The second path is the only wake-up for a manager whose doorbell is silent; the
  manager skill already handles a duplicate once.
- **Cost.** A manager-written doorbell record (`maestro-epic.cjs` command and `epics.ts` lib), the
  worker-side check, manager and template text, tests that only the receiver's record counts, patch bump,
  libs, parity.
- **Risk.** Medium: a stale or wrong record leaves a host worker's report unseen.

## 5. O2: render the `excluded` command text instead of print-then-run (don't build)

- **What it builds.** The skills carry the exact `excluded <id>` command lines, so the manager or
  orchestrator runs them in one call instead of printing then running.
- **Evidence for.** Not measured; 1 turn per call in theory.
- **Evidence against.** The printed form depends on the installed plugin path and the sandbox
  exclusion; a form rendered at `maestro-update` goes stale when either changes, and a wrong form is
  refused or runs outside the exclusion.
- **Cost.** Render step in the orchestrator and manager templates, install code, parity, tests.
- **Risk.** Medium: stale commands in a published skill.

## User choices

Recorded from manager answer q012 (2026-12-18T17:24:09Z), the user's choice asked in the manager session:

- O5 (narrowed to p019): **build**. `plan` refuses a `mark-task-done` step; the auto-mark part of O5 stays out.
- 1b: don't build
- O4: don't build
- #6: don't build
- O2: don't build
