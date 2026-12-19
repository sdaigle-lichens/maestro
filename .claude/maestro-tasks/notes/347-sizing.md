# 347 — A coded plan from the task's workflow, run by hooks: sizing

No code changed for this note. Measured on main at 8de54466, plugin 0.16.117. Hook behaviour measured
live on Claude Code v2.1.352 (see "Probe" below). Cold-reviewed twice by `maestro:plan-reviewer`;
its findings (F1–F19 and a final 15-item pass) are folded in and cited where they changed the note.

## The fact everything follows from

**Every subagent report reaches the orchestrator as a new turn, and a `UserPromptSubmit` hook on that
turn reaches the model. Nothing else does.** Measured, not inferred:

| Question | Measured |
| --- | --- |
| `PostToolUse` on `Agent` at completion? | **Never.** Every `Agent` call, foreground included and from `REPL` too, returns `status: "async_launched"`; `PostToolUse` fires at launch only. A `REPL` program cannot await an agent either. |
| A report (background, foreground, a `SendMessage` resume, each of two parallel agents) | Arrives as a new turn. `UserPromptSubmit` fires once per report and its `additionalContext` reached the model, with and without Code Mode. |
| Which agent reported? | In the hook's `prompt` field: `<agent-message from="<agentId>">` (no Code Mode) or `<task-notification><task-id><agentId></task-id>` (Code Mode). The start of the hand-back text was seen in the same field; **that it is complete was not verified** (the probe logged 600 characters, F19). |
| Calls made inside `REPL` (Code Mode) | Hooks fire for each inner call (`Agent`, `SendMessage`, `Bash`, `Read`) and for `REPL`; their context reaches the model after the `REPL` result. Bookkeeping and a dispatch can share one `REPL` call. |
| `SubagentStop` vs the report | **No ordering.** With a 4 s `SubagentStop` hook, `UserPromptSubmit` fired before it started (2 of 4 reports) or while it ran (2 of 4); Claude Code never waited for it. A resume can also fire `SubagentStop` both before and after its hand-back (the interim case, `160`). |
| `SubagentStop` output | Goes to the subagent only (docs). It writes the `handoff` entry to `log.jsonl` and interim records and issues to `session.json`. |
| Stops with no `agent_type` | Several per run (Claude Code's own helpers), with an `agent_id` and no report. |

So the next action can be injected by **one `UserPromptSubmit` hook** that reads the agent id and the
hand-back **from its own input**. It must not wait for `maestro-subagent-log.js`'s `handoff` entry
(F13: that entry is usually not written yet, since Maestro's `SubagentStop` waits up to
`HANDBACK_WAIT_MS = 3000`, `handoff-label.ts:341`).

### Probe

Scratch project `/tmp/claude-501/probe-347/project` with logging hooks on every event; a dummy task
per run; the session reported which hook tokens reached it. Logs in that folder:

| Run | Log | HOME | Covered |
| --- | --- | --- | --- |
| 1 | `events-run1.jsonl` | throwaway | foreground, background, resume, 2 parallel |
| 2 | `events-run2-norepl.jsonl` | real | none: no `REPL` tool without Code Mode |
| 3 | `events-run3-codemode.jsonl` | **real** | the same from inside `REPL`, with `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1` (what Maestro sets for Docker workers with `worker_code_mode`, `lib/maestro-worker-runtime.cjs:783`) |
| 4 | `events.jsonl` | throwaway | background, resume, 2 parallel, with a 4 s `SubagentStop` hook |

Runs 2 and 3 used the user's real HOME, which `.claude/rules/probes-use-throwaway-home.md` is meant to
avoid (F15); the user ran them knowingly. The real `~/.claude.json` now trusts the scratch folder.
Not tested: two parallel agents under Code Mode.

## Measured

### Orchestrator calls per step (session logs)

**One run only (F1).** Task 344's log
(`maestro-task-344/.claude/maestro_sessions/e52b7579…/log.jsonl`) was measured before its worktree
landed and was removed; the figures below cannot be re-derived. 342's and 346's logs are gone too; the
large `log.jsonl` files in the main checkout are manager sessions. See "User's choice" for AC1.

Window: from `plan` to `done`. Path: backend → manager review → test → reviewer FAIL → backend (resume)
→ test → reviewer (resume) → scribe. 7 dispatches, 1 loop-back, no human review.

| Kind | Calls |
| --- | --- |
| Dispatch (`Agent` ×5, `SendMessage` ×2) | 7 |
| Bookkeeping: `plan`/`plan-show`/`done` 3, `plan-step` 9, `handoff-issues` 7, `maestro-resume-target` 3, ad-hoc `maestro.json` route lookups 2 | **24** |
| Manager review (`review-request`, `review-verdict`) | 2 |
| Setup and judgement (set-session-workflow, claim, worktree, epic `of`, brief, `git status`) | 9 |
| **Model turns** (`REPL` calls) | **18** |

Turns, not calls, are the cost: each is a full model turn over a 30–78 % context, 5–10 s. Counted as
`REPL` calls; direct calls outside `REPL` would add turns, and bookkeeping already batched into a
dispatch `REPL` call costs none (F10), so the per-hand-back split is an upper bound on lookup turns:

| Hand-back | Turns | Why more than 1 |
| --- | --- | --- |
| (start) plan → backend | 2 | `plan` output read before dispatching |
| backend → manager review → test | 4 | 2 are the manager review itself (stay); 1 is `handoff-issues` + `plan-step` before the brief |
| test → reviewer | 1 | — |
| reviewer FAIL → backend | 2 | `resume-target` output needed to build the `SendMessage` |
| backend "fix done: re-review" → test | 4 | the edge says **reviewer**, the reset plan says **test**; two `maestro.json` lookups, then test |
| test → reviewer | 2 | `resume-target` again |
| reviewer → scribe | 1 | — |
| scribe → done | 1 | — |

Up to **7 of the 18 turns** wait on a lookup.

- **B (a `next` command)** still costs a turn to read its output: saves the initial `plan` turn and the
  edge-vs-plan detour, **~3 of 18**.
- **B+ (hook injection)** delivers the action with the report: start 2→1, backend 4→3, FAIL 2→1,
  fix 4→2 (one judgement turn stays for the skipped step, F3), test 2→1: **~6 of 18**.

### Across runs (`.claude/maestro-metrics/metrics.json`)

8 Backend runs; agent runs per run 10, 4, 4, 10, 8, 4, 6, 11 (mean 7.1); the three 4-run ones had no
loop-back. Scaled from 344: **B ≈ 1–2 turns per Backend run, B+ ≈ 3–5.** Estimates from one log.

### Routing text in the orchestrator template (`plugins/maestro/templates/maestro/SKILL.md`, 43,414 B)

| Section | Bytes | Moves into code? |
| --- | --- | --- |
| Step 2 — Match to workflow | 7,077 | no (choosing the workflow stays judgement) |
| Step 3 — Execute the workflow | 23,679 | partly, see below |
| of which: `plan` / `plan-step` / loop-back reset paragraph | 930 | yes, down to ~250 |
| `HANDOFF: success` + condition-edge + `resume-target` block | 829 | yes, down to ~200 |
| `handoff-issues` intro + routed near-miss | 443 | yes, folded into `next` |
| missing-HANDOFF, missing-payload, no-route, `blocked` bullets | 4,040 | no: judgement and stops |
| `manager review` / `human review` stops | 14,901 | no |
| TaskCreate + mark-task-done paragraphs | 1,067 | no |
| Steps 4–8 + Principles | 11,230 | no |

Movable ≈ 2.2 KB; B adds back ~0.6 KB: **−1.6 KB net**, ~4 %. The gain is in turns, not text.

### What it costs to ship a STEPS-region change

- a **patch** bump of `plugins/maestro/.claude-plugin/plugin.json` (0.16.117 → 0.16.118);
- **`! pnpm refresh:runtime` from the user** (libs, `.claude/scripts` mirrors, the rendered STEPS
  region, 39.6 KB; the sandbox cannot write `.claude/skills/`);
- the parity test (`test/core/parity.test.ts`).

One user command per landing, as for any runtime task. Other projects get it after `/maestro-update`.

## The `/to-maestro-tasks` rule this would change

`plugins/maestro/skills/to-maestro-tasks/SKILL.md`, line 65: "**Do not name agents or workflows** in
`whatToBuild`; choosing the workflow is the orchestrator's job". Line 9 calls each file
"workflow-agnostic"; line 67 has the orchestrator pick the workflow from `whatToBuild`.

| | Binding field (`## Workflow: Backend`) | Hint (orchestrator may override, says so) | **No field** |
| --- | --- | --- | --- |
| Rule change | reverse lines 65 and 9 | soften line 65; Step 2 gains a one-line override report | none |
| Stale workflow (renamed or removed before the run) | must refuse or fall back; no right to pick better | falls back to Step 2's pick, reported | n/a: Step 2 picks from what exists |
| Task runs later, on another branch, after an app edit | the writer's name may be wrong | same, costs one reported override | no risk |
| Task needs code but names a docs workflow | wrong run, by rule | caught by Step 2 | caught by Step 2 |
| What it buys here | **nothing no-field lacks**: the plan is built when the workflow is recorded | same | plan built from the name given to `maestro-set-session-workflow.cjs` |
| Older task files | Step 2 as today | same | unchanged |

**The field is orthogonal to both gains.** Recommend **no field**; if one is wanted, a hint, never
binding.

## The workflow-name check

With no name, `resolveWorkflowName` (`success-path.ts:16`, also `maestro-set-session-workflow.cjs:64`)
picks the first workflow, else `default`; that fallback is not sized here. The gap: **a given name is
recorded unchecked.** A misspelled or renamed workflow becomes `session.workflow`, and then, silently:
`SubagentStart` falls back to `resolveSearchList`'s union-and-warn (only the subagent sees the warning);
`judgeLandedHandback` skips the route check (`maestro-task-status.cjs:4072`); `maestro-validate-tasks.js:112`
exits without validating (F9).

- `maestro-set-session-workflow.cjs`: when `.claude/maestro.json` has workflows and the name is not
  among them, print `Maestro session: no workflow "<X>" in .claude/maestro.json (it has: A, B, C).
  Nothing recorded — pick one and run this again.` and exit 1. No fallback to the first workflow.
  **When `maestro.json` is missing or has no workflows, accept the name as today** (the HANDOFFS
  fallback reads "No workflows configured yet"). ~20 lines plus tests.
- An older runtime keeps recording unchecked names, as today.

## Where the plan is built and who owns it

| Candidate | Verdict |
| --- | --- |
| **`maestro-set-session-workflow.cjs`** (called once in Step 2) | **Chosen.** After the name check it builds the plan from `successPathSteps(wf, instances)` (already exported by `lib/maestro-session.cjs`, which the script requires; it already yields `manager review` / `human review` / `/skill` labels). **It keeps an existing plan when the recorded workflow is unchanged** (the script is re-run on purpose, header lines 106–107 and template line 33) and rebuilds only on a real switch, saying so (F8). ~35 lines. |
| `UserPromptSubmit` hook | No: fires before Step 2 has chosen. |
| `maestro-step1-gates.cjs` | No: same reason. |
| A new `maestro-task-status.cjs` command | Works, but adds a call set-session-workflow already makes. |

`session.json` `plan` stays the one record. The plan logic moves into core (new
`apps/maestro/src/core/plan.ts`, bundled into the lib: `planStepCommand`'s loop-back reset, ~60 lines
out of `maestro-task-status.cjs`), shared by the CLI, `next` and the hook. `plan` / `plan-step` stay
for repairs, review stops and skill steps.

## Options

| | A. Plan in code, advanced by the stop hook | B. A + one `next` command | **B+. B + one injection hook (recommended)** | C. Plan-step keying (superseded) |
| --- | --- | --- | --- | --- |
| What changes | set-session-workflow builds the plan; `maestro-subagent-log.js` marks the stopping agent's `@step` (rule below) done on a valid hand-back and applies the loop-back reset | A, plus `maestro-task-status.cjs next`: settles any `pending_interim` through `judgeLandedHandback`, prints the issues, the plan and **one** action line: `NEXT: Task @test` / `NEXT: SendMessage <agent_id> — deliver: <files>` / `STOP: manager review` / `RUN: <script>` / `WAIT: @frontend` / `ASK: <candidates>` | B, plus `maestro-next-action.js` on `UserPromptSubmit`: parses the agent id from either envelope; looks up the agent's type in the `dispatch` entry `SubagentStart` already wrote (`maestro-subagent-log.js:237`, field `agent`), since `UserPromptSubmit` carries no type; ignores ids with no dispatch entry or no planned `@step` without marking them settled (F14); judges the hand-back **from the prompt text** through `judgeLandedHandback` (falling back to the session transcript if the text looks cut, else printing nothing, F19), advances, records the **run** as settled (`<agent_id>` + its run start, `runStartedAt`, `maestro-subagent-log.js:281`), prints `next`'s output; prints nothing for a run already settled. A resume is a new run of the same id, so it is judged and advanced again. **The stop hook stops advancing under B+ and only logs** (F16). `next` stays the fallback. | B, plus `SubagentStart` takes identity from the plan's dispatched step; ~25 type-keyed places (345's table) key on instance |
| Files | set-session-workflow, `core/plan.ts` (new), `maestro-subagent-log.js`, `maestro-task-status.cjs`, template, build | A's + `core/next-action.ts` (new; composes `handoff-routes.ts`, `agent-runs.ts` `resumeTarget`, `resume-delivery.ts`) | B's + the hook script, one entry in `hooks/hooks.json` on the existing `UserPromptSubmit` event, the install hook manifest | B's + ~25 places, a PreToolUse `Agent` dispatch record |
| Rough lines (source + tests) | ~180 + ~170 | ~330 + ~270 | ~420 + ~370 | ~750 + ~520 |
| Turns saved per Backend run | ~1; ~10 calls | ~1–2; ~3 of 18 in 344 | **~3–5; ~6 of 18 in 344** | as B+ |
| Injected text | template −0.7 KB | template −1.6 KB net; `next` prints 3–8 lines per hand-back, replacing `handoff-issues` + `resume-target` output | as B, delivered with the report | as B+ |
| Hook dependency | none toward the parent | none | **measured** (probe runs 1, 3, 4); one judge shared by two hooks, pinned by a test | a PreToolUse `Agent` dispatch record |
| Version bump | patch | patch | patch (new script on an event the plugin already hooks) | patch |

**Recommendation: B+, built as B first.** B (`core/next-action.ts` + `next`) is the logic and the
fallback. The hook is ~90 source lines more and doubles the turns saved; the probe removed its
unknowns. **Two new rules, because the two hooks race (probe run 4):**

1. **One writer (F16).** Under B+ only the injection hook (and `next` as fallback) advances or resets
   the plan; `maestro-subagent-log.js` only logs. A reset is not idempotent: it bumps `plan.loopbacks`
   (`maestro-task-status.cjs:4044`), which sets the human-review round (`human-review-gate.ts:111-112`),
   so two writers would count one loop-back twice. Every advance also records the **run** it was
   applied for (`<agent_id>` + run start, never the id alone: a `SendMessage` resume keeps the id, and
   resumes are how loop-backs run) and skips a repeat of that run. Tests run both hook orders, and one
   agent id reporting twice (a resume) advances twice.
2. **Settled runs are final (F17).** The hook judges the hand-back from its own input, never from the
   `handoff` entry, and records the run as settled. The stop hook, often still running then, skips
   its `pending_interim` and `handoff_issues` writes for a settled run, so `handoff-issues --final`
   never promotes it to `missing` and `done` is not falsely blocked. A test pins that both hooks judge
   the same text the same way.

**C is superseded** (kept in the table for the record, not a choice): step identity comes from a name
per step (forks today, generated agents later, below), and C turns a mis-marked plan into wrong
subagent context.

## Which step a report marks (F18)

**Mark the one pending `@step` whose instance resolves to the stopping `agent_type`.** This is exact
because **a type appears at most once per workflow**: the canvas will not place it twice
(`workflow-canvas.tsx:1101`, `placedAgentTypes`), which is why 345 chose forks. So "the same agent more
than once" means a loop-back or a resume of the same step; a second step that needs one type twice is a
fork, a different type. If a hand-edited `maestro.json` puts one type at two steps, there are two
candidates: mark nothing and record `plan_mismatch`. No dispatch record is needed.

## Behaviour under each case (A, B and B+)

| Case | Behaviour |
| --- | --- |
| **Loop-back** | **One rule (F3): mark the dispatched edge target, list what it skips.** On a condition edge that points back to an earlier `@step`, apply the existing reset (target and everything after, keeping a passed `manager review`, `150`); `next` prints `NEXT:` for **the edge's target** and lists the pending steps it skips (`skips: @test`). The stopping agent is accepted when it is the edge's target, not only when it is the plan's first pending step; the target is unique because types are unique (above). `done` refuses until the skipped steps are done or marked `skipped`, so the model decides, in one turn, whether to rerun them (344's case). |
| **Interim hand-back** (`160`: stop logged before the hand-back flushed) | Never advances from the stop. `next` settles `pending_interim` through `judgeLandedHandback` first, then advances (F4). The B+ hook judges from the report text it was given and marks the run settled, so a later stop-hook interim for it is skipped (F17). |
| **Interim report** (agent stopped with no `HANDOFF:`, maybe to be resumed) | The hook prints `no HANDOFF yet` and marks nothing. It never promotes it to `missing` itself; `160` defers that to `handoff-issues --final`. |
| **Conditional step** (346: `guard-diff-check.mjs` prints `cold-review` or `skip`) | `next` prints `RUN: node scripts/guard-diff-check.mjs <base>..HEAD, then take the edge it names`; scripts never run project scripts. A skip needs a **`skipped` status (~60 lines, F6)**: `currentReviewStop` (`human-review-gate.ts:106`) must treat it as finished, or a `skipped` step before `human review` hides the stop from `maestro-human-review-gate.js` and `worker-question-gate.ts:128`; plus `renderPlan`, `done`'s pending filter (`:4355`), `plan-step`'s accepted statuses, a lib rebuild, and a test that a skipped step before a review stop leaves the stop current. |
| **Skill step** (`/<skill>` in the success path, run inline with `Skill`) | No subagent, no stop (F7). The model marks it with `plan-step "/<skill>" done` after the skill returns; `next` then prints the following step. No hook on `Skill`. |
| **Parallel dispatch** (a frontend + backend pair) | Each report carries its own agent id (probe run 1, two turns), so each marks its own `@step`. `next` after the first prints `WAIT: @frontend still running` (from the dispatch entries). Two of the **same** type stay unsupported. Not probed under Code Mode. |
| **Containerized worker** | Same scripts and hooks in the container; Code Mode is on there, and probe run 3 covers it. `STOP: manager review` hands over to the unchanged approval paths. |
| **Run without a plan** | `next` prints `NO PLAN: run plan "<labels>"` and no action; the template keeps the manual `plan` line. **`done` passes with no plan** (`pending = []`, `:4355`) and `currentReviewStop(null)` is null, so "no plan" must be loud or the human-review gate loses its stop. |
| **Missing or renamed workflow** | Refused by the name check before any plan is written (except with no workflows configured). |
| **Re-run of set-session-workflow** | Same workflow: plan kept. Switch: plan rebuilt and the switch reported (F8). |
| **Older runtime** | `next` unknown: the CLI prints usage, and the template says to fall back to `handoff-issues` + `resume-target`. Stale hooks never advance, `done` refuses until steps are marked by hand: safe, slower. `maestro-check-runtime.cjs` flags it. Without the B+ hook, no `NEXT:` arrives and the template's "if no `NEXT:` line arrived, run `next`" covers it. |
| **A report the hook could not judge** (unknown envelope, hook failure) | No `NEXT:` line; the model runs `next`: B's behaviour, one turn slower. |
| **Older task file** | Unaffected: no field recommended. |

## What the model still decides

- Which workflow (Step 2).
- Every `Task` and `SendMessage` call: a hook cannot spawn a subagent. `next` only names the call.
- Marking skill steps and review stops; whether a skipped-over step reruns after a loop-back.
- A fullstack fix's builder; human-review corrections; a FAIL label matching no single edge (`ASK:`);
  a missing `HANDOFF:` line; `blocked`.
- The content of every dispatch prompt and brief.

## Review stops stay the model's and the user's

- **No hook and no `next` marks a review stop.** The advance function takes the stopping agent's
  `agent_type` and only marks a label beginning with `@` whose instance resolves to that type.
  `manager review` and `human review` have no agent and never match; the model marks them with
  `plan-step "<stop>" done` after a recorded `review-verdict` or the user's approval through the
  human-review gate. A test: advancing with any agent type never changes a review-stop step.
- **A passed manager review survives hook-driven resets** (the same reset as `plan-step pending`,
  `maestro-task-status.cjs:4040`); pinned through the hook path too.
- `done` still refuses unfinished steps, and `currentReviewStop` reads the same plan (with `skipped`
  counted as finished).

**A plan marked late or wrongly** cannot change a subagent's context under A, B or B+:
`SubagentStart` still injects by `agent_type`. The damage is a wrong `next` line, caught by: marking
only the stopping type's own pending `@step` (no such step, or two, records a `plan_mismatch` issue
that `next` prints); interim stops never advancing; `done` refusing unfinished steps. Under **C** the same mistake
hands the next agent the previous step's routes, lane and skills: the silent failure.

## Option C against 041's warning, and against 345's forks

- 041 warned that identity carried in the `Task` prompt is "a protocol it will get wrong silently". C
  derives identity from **plan position**, as silent when the plan drifts; 344 shows the orchestrator
  leaving plan order by judgement. C needs a PreToolUse `Agent` record of the dispatched step, and
  **parallel dispatch of one type**, the case C exists for, still has two candidates.
- Forks would coexist with C: a fork is its own type, so C matters only for one type placed twice,
  which 345 solved with forks (346 builds one).

## The user's second goal: one agent at several steps

The user's two goals for this work: (1) fewer orchestrator turns, (2) **one agent placed at several
steps of a workflow**, e.g. `backend → reviewer (cold review) → test → reviewer (full review) → scribe`.
B+ serves (1). **(2) already works today with a hand-made fork:** 346's `reviewer-cold` is "reviewer at
a second step". Proposed, to be sized as its own task: **step names mapped to generated agents**, i.e.
345's option A (a fork per extra step) made automatic and hidden. It buys convenience and safety, not a
new capability. (345-B, every instance a project agent, is a larger variant.)

- **Why a name per step:** `SubagentStart` receives only `{ agent_type, agent_id }`; the agent's name is
  the only step identity that reaches the hooks. Guessing the step from the plan (option C) gives the
  agent the wrong context, silently, whenever the orchestrator dispatches anything but the `NEXT:` step.
- **Canvas:** the user places `reviewer` twice and names the steps (`cold review`, `full review`). The
  one-type-per-workflow block (`workflow-canvas.tsx:1101`) becomes one-step-name-per-workflow.
- **Generated agents:** on save and on `/maestro-update`, each step that reuses an agent gets a project
  agent rendered from that agent's template, e.g. `reviewer--cold-review`, re-rendered like the
  orchestrator and never hand-edited (the fork path, `agent-fork.ts` / `agent-sync.ts`, already copies a
  template and keeps it in sync). **Each gets a fork record** (`agent-forks.json`): with it, the
  channel write guard (`channel-write-guard.ts:70-75`) and the drift script
  (`maestro-workflow-drift.cjs:39-58`) already recognise it by its template, since 346.
- **Run time:** the step's instance stores the generated name as its `agent`, so `successPathSteps` and
  `NEXT:` name it (`NEXT: Task reviewer--cold-review`) and `SubagentStart` sees it. Types stay unique
  per workflow, so "Which step a report marks" holds and B+ needs no change.
- **What it removes, and what it does not:** the *silent* failure goes: an agent always gets the context
  of the step it was dispatched as. Dispatching the wrong step is still possible, caught by
  `plan_mismatch` and `done`, not prevented. Two **different** steps of one agent can run at once; two
  runs of the **same** step in parallel still collide (one lane, one resume target), as today.

**Scope for the new task** (found by review, not designed here):
- the generated name scheme, and migrating 346's hand-made `reviewer-cold`;
- **generating from a project agent:** `forkAgent` refuses one (`agent-fork.ts:112`), and `test` and
  `scribe` are project agents in this repo, so "scribe at two steps" fails on the fork path today;
- **handoff templates per generated agent:** fork creation copies avatar, type and tag, not handoff or
  report rows (345's table); generate the pair templates (`.claude/handoffs/backend/reviewer--cold-review.md`
  and back) or fall back to the template's pair;
- **every role lookup resolves through the template:** `TEST_HINT_SENDERS` / `TEST_HINT_RECEIVER`
  (`handoff-routes.ts`), report seeds (`report-defaults.ts`), the inject hook's `scribe` gap path,
  `run-metrics.ts` `successOrder`, the drift script's `CORE_AGENTS` (`:36`, `:291`);
- **the validators:** 041's `duplicateAgentTypes` (used by `maestro-render-orchestrator.cjs:13`) and
  the app-side validator re-keyed on step name; `instance-picker.tsx`, which offers a fork today;
- **agents load at session start:** a running session, or a worktree made before the save, cannot
  dispatch a newly generated agent. Rule: regenerate, then start a new session; dispatching a missing
  generated agent is refused with that instruction;
- **older runtimes:** a project that has not re-installed names an agent with no file; same refusal;
- per-step overlays (a cold review gets no builder notes).

## User's choice

Recorded 2026-12-18.

- **Option: B+, built as B first.** A build ticket follows.
- **Second goal:** a separate sizing ticket explores step names mapped to generated agents ("to improve
  convenience and safety"), with the scope above. Hand-made forks stay meanwhile.
- **AC1: "we can close with a single run."** 347 closes on the 344 run plus the probes; the second-run
  requirement is waived by the user.
- **Task-file field: left open** for the B+ ticket to settle (none or a hint).
- **Loop-back rule: agreed.** `next` follows the edge target and lists the skipped steps.
- **Plan writer: the new B+ hook** (and `next` as fallback) advances; the stop hook only logs;
  settled state is keyed per run. The user adds: "maybe the hooks should be refactored if needed", so the
  B+ ticket may restructure `maestro-subagent-log.js` (e.g. split logging from judging into the shared
  core judge) rather than bolt a second writer beside it.

## Decided in 348

The workflow hint is **no field**: a task file gains no workflow hint (the question was a hint in task files, never one in `maestro.json`), and none would be binding. The
action line is computed from the plan, the log and the workflow graph alone (`next-action.ts`), and a
step that a project script decides (the cold-review check) is read from its condition edge's label
(`<label>, and \`<command>\` ...`), which already carries it. `to-maestro-tasks` is unchanged.

See `354-turns-per-hand-back.md`: 350's run measured with the same method (1.6 turns per hand-back against 344's 2.1; the hook fired on all five hand-backs, from session.json).
