---
name: maestro-architecture
description: "How the Maestro runtime works: maestro.json to live orchestrator, hooks and Step 0, skill and handoff injection, channel delivery and run_id, per-session state. Use when asking how the orchestrator, hooks or handoffs behave, why a subagent missed skills or a payload, or which file is authoritative."
metadata:
  type: concept-skill
  version: "2.60"
  last-update: 927c91a91a3aa562c77d39279ebe687408741923
---

# Maestro Runtime Architecture

Maestro turns a project into a multi-agent workflow: the user manually invokes the **`/maestro`** skill, which classifies each request, runs whichever Step 1 gates the project has turned on (by default, none), picks a configured workflow, and dispatches subagents whose skills + handoff rules are injected at runtime from `.claude/maestro.json`.

This doc covers the **runtime** half — the part that only exists inside a Claude session. The **authoring** half is the Maestro desktop app (`apps/maestro`), documented in the `workflow-view` and `rule-view` skills. The two meet at `.claude/maestro.json` and nowhere else.

```
authoring (apps/maestro, no session)     runtime (this doc, session only)
  /workflows + /rules canvas      ──▶    .claude/maestro.json   ──▶   orchestrator + hooks
        saveConfig() writes it              (source of truth)          read it every session
```

That split is the whole point of the architecture. Everything on the left is deterministic node
code — reading files, writing JSON, rendering a table, moving rule files — and needs no model.
Everything on the right needs a live session because it fires _on session events_. There is no
longer any transport between the two: no container, no port, no `/tmp` channel file, no hook that
blocks waiting for a UI. A save is an IPC call in the desktop app; a hook is a script the session
runs.

## How the runtime gets there

Two paths write the same files and end at a rendered orchestrator over a seeded `maestro.json`: the
desktop app's `/maestro` route (`installRuntime()` in `src/core`, no session involved, and the path
to prefer) and `/maestro-install` for a machine without the app. Both copy the runtime scripts into
`<project>/.claude/scripts/`, register the hooks in the project's own `.claude/settings.json` (`290`: unless the protected plugin delivers them, in which case they are registered by the plugin only and the install removes any project-form entries),
ignore the session files from the repo-root `.gitignore`, and seed `maestro.json` **only when
absent**. Rendering is always a separate step afterwards, because the renderer consumes
`maestro.json` and writes into `maestro/SKILL.md`, so both must already exist — which is all
`/maestro-update` is.

`/maestro-uninstall` reverses the hook registration and clears the session files; `--purge` also
removes the orchestrator skill, the copied scripts and `maestro.json`.

**The full pipeline — the asset and hook manifest, the two implementations that must agree, how
staleness is decided, and what a purge deletes — is the `installing-maestro` skill.** What follows
here is what those files then *do* inside a session.

**What an install cannot do:** author a graph. It seeds one. Adding a workflow, moving a node,
promoting a skill from referenced to loaded, or assigning rules is the app's canvas or a hand-edit —
and the `rules` slice starts empty either way, since placing rule files is `maestro-apply-rules.js`'s
job.

## Runtime lifecycle (one session)

```
User invokes /maestro in a session
        │
        ▼
UserPromptExpansion hook (matcher "maestro") → maestro-step0.js
  • Step 0, before the expanded prompt reaches the model: readiness (maestro-check-runtime) + forked
    agents (computeAgentSync). Healthy ⇒ silent. Behind ⇒ one instruction as context. Not installed
    ⇒ exit 2, and the invocation never happens. Versions compare semantically (`087`,
    `runtime-version.ts`): a project NEWER than the plugin is not behind — `pluginBehind` + one
    notice ("update the plugin, never /maestro-update"), and the session continues.
        │
        ▼
Orchestrator (.claude/skills/maestro/SKILL.md):
  (no Step 0 — it is not a step any more; the hook above is the whole of it)
  Step 1  custom checks (OPTIONAL gates). The template holds three lines amounting to "do what
          the injected line says"; the injected `maestro-step1-gates.cjs` line supplies the
          step itself. A freshly seeded project: "no gates enabled, continue to Step 2".
  Step 2  classify request → node .claude/scripts/maestro-set-session-workflow.cjs "<workflow>"
                              └─ writes { workflow, generated_instances } → THIS session's
                                 maestro_sessions/<session_id>/session.json, and ends any
                                 team meeting in it (closeMeeting)
  Step 3  execute the workflow: the success path from the Maestro:HANDOFFS list,
          TaskCreate per step, Task() each agent step (`203`: the project's `.claude/agents/<name>.md`
          first, `maestro:<name>` only when the plugin ships it; built-in and other plugins' agents keep
          their name). No TaskCreate (`083`): the path is
          built in code from the workflow's success path when the workflow is recorded (`maestro-set-session-workflow.cjs`, `348`), `plan-step` marks each step in session.json, and Step 4's
          `done` refuses while a planned step (manager and human review included) is unfinished, or while a
          workflow agent's stop is still unflagged in `pending_interim` (`203`). `plan` refuses a
          `mark-task-done` label (`343`): that node is the `done` command, never a plan step, and `done` and
          `plan-show` skip one left in an older plan. In a worktree
          run Step 4 offers a user-approved commit before ever mentioning merge, and every command
          handed to the user carries absolute paths (the session's cwd IS the worktree). Step 3
          (`104`): a denied agent channel write is not retried by resuming — the orchestrator writes
          the file from the agent's returned payload (see `sub-concepts/channels.md`).
  Step 4  mark the task done (the mark-task-done node; it no longer commits), then the OPTIONAL
          task-routing nudge (`046`)
  Step 5  post mortem: notes in the task file, and the always-on /maestro-post-mortem question (`049`), and in an epic the worker records its own items before Step 6 (`252`)
  Step 6  report to the epic (only when `done` printed an epic report command, `084`); a done
          report is REFUSED unless it names an existing commit on the task branch (`170`); with `origin/HEAD` unset every done report is refused (`182`); a non-done report on a done task needs no findable commit (`221`)
  Step 7  end skills (injected `maestro-end-skills.cjs` line, `089`), then the landing skill last (`192`: `landing_skill`, appended by the same line; `193`: `land-the-task-with-pr` ends with a pull request instead of a merge, so there is no merge step); Step 8 (worktree only) merge.
          A main-checkout task merges the same way after `switch-back`; `merge` verifies (`170`); a containerized worker never merges, the host does (`189`), running the `land-the-task` step 9 sequence planned by `merge-plan` (`212`); `173`: it merges the task tracker itself and refuses, naming files, on other local changes it would overwrite (`task-queue`'s `task-claims.md`)
        │
        ▼ (each Task → subagent)
SubagentStart hook  (matcher ".*")  → maestro-inject-agent-context.js
  • reads active workflow from this session's session.json + the instance from maestro.json
  • FIRST run of this agent_id: injects skills + condition-edge routing + per-route payload
    protocol + report format;  RESUMED run: one reminder line instead
  • REQUIRED-payload block on EVERY pass (`087`, `payloadRequirement`): names the channel file per
    payload route — with shapes on a first/cold run, file names only on a resume
  • if the active workflow can't be resolved → prepends a ⚠️ warning (skills may be unioned/wrong)
  • cold run: restores a pre-restart delivery after a resumable end first (`159`, see channels.md),
    then inlines + retires this run's lane files. RESUME (`088`): Claude Code DROPS the whole
    additionalContext, so nothing above reaches it — its lane files go by path in the orchestrator's
    SendMessage (resume-target's `deliver:` lines) and are retired at its own SubagentStop
  • lanes are read only in this session's own scope (`144`, .claude/channels/<scope>/)
  • scribe lane (`112`): a skill-gap report is inlined to every same-scope scribe, any run, kept until
    the scribe's SKILL_GAPS_HANDLED: line (its SubagentStop) or the 14-day sweep retires it
  • starting-context budget (`300`): every block is a tiered part; `fitContext` keeps `additionalContext`
    at or under 8,500 characters (Claude Code caps it at 10,000). Required parts (HANDOFF labels, payload
    file names, notes) stay inline; spillable parts move to `.claude/channels/<scope>/.context/<agent_id>/`;
    a same-run hand-off that does not fit stays in its lane and is named by absolute path
        │
        ▼
Subagent runs, writes its payload, ends with a HANDOFF: line (in its final text, or inside a
SubagentHandback/SendMessage tool call — the SubagentStop hook recovers it from the transcript)
        │   SubagentStop judges it: a stop with no hand-back call yet is an INTERIM stop (`160`), held
        │   in session.json pending_interim and judged by `handoff-issues`, not by the stop itself
        │   UserPromptSubmit hook (`maestro-next-action.js`, `348`), in no fixed order with it: judges the report in the prompt, settles the run once in session.json `settled_runs`, and prints one NEXT / STOP / RUN / WAIT / ASK line (see Next action from code)
        ▼
Orchestrator reads HANDOFF:  → `success` continues the success path; a matching label routes back
                               to that node (resuming that agent when it already ran this session)
                               `handoff-issues` lists any judged problem (missing label, unknown route, missing payload);
                               `handoff-issues --final` after the path's last agent step also flags that stop (`203`)
        │
   (every tool call, all agents)
        ▼
PreToolUse hook (matcher ".*") → maestro-session-log.js → appends one line to this session's log.jsonl
        │
        ▼
SessionEnd hook → maestro-session-cleanup.sh (plugin) / .cjs (project copy)
                  → on a FINAL end deletes ONLY THE ENDING SESSION'S directory; a resumable
                    `reason` keeps it and appends one `session_end` line to its log (`077`, `159`)
                  → sweeps .claude/channels/: a final end retires the own scope's .consumed/ and .context/ (`300`)
                    outright, a resumable one only ages it out (`159`); everything else only
                    past 14 days (`144`). Keeps maestro.json and the orchestrator skill.
```

**Next action from code (`348`).** After a hand-back the orchestrator's next action is computed, not looked up. Two writers only, the `UserPromptSubmit` hook and `maestro-task-status.cjs next`; the SubagentStop hook settles nothing in the plan.

| Line | Meaning |
| --- | --- |
| `NEXT:` | a fresh dispatch, or a `SendMessage` resume with the `deliver:` files to name |
| `STOP:` | a manager or human review stop |
| `RUN:` | a step a project script decides (the cold-review check); take the edge its label names |
| `WAIT:` | a parallel agent still running on a step that is next or earlier, or the agent of a kept off-plan target (`plan.off_plan_target`, `401`) |
| `ASK:` | no single route; ask the user |
| `NO PLAN:` | the session has no plan; the run is loud, never silent |

- **The plan is built in code.** `maestro-set-session-workflow.cjs` builds it from the recorded workflow's success path (`planForWorkflow`). An unknown workflow name is refused with the existing ones listed (no refusal when none are configured). Re-recording the same workflow keeps the plan; a real switch rebuilds it and says so. `plan <labels...>` over an existing plan (`359`, `rerecordPlan`): each step keeps the done or skipped status of its matching old step (the k-th copy maps to the old k-th copy only when the label count is unchanged, otherwise it stays pending), a new label is pending, a dropped label is gone, the loop-back count is kept, and a finished manager or human review stop reopens when an unfinished step now runs before it that did not before (a new, ambiguous or moved step).
- **Stop instructions by command (`373`).** Each orchestrator stop's full text comes from `node .claude/scripts/maestro-task-status.cjs stop <name> [--full]` (`manager-review`, `human-review`, `approval`, `handoff-issues`, `blocked`, `question`), not from the template. Text: `stop-instructions.ts`; CLI: `plugin-entries/maestro-stop-instructions.ts`. The first call per run prints the whole text, later calls one reminder line; `--full` prints it again. `plan.stops_shown` records the stops printed and `plan.stops_task` the task they belong to, so a new `--task` prints in full again while step progress is kept. Mode-dependent wording comes from the worker's recorded launch settings, never the live `maestro.json`.
- **Runtime rules by command (`374`).** The container-only and host-only text of orchestrator Step 2.3 and Step 8 is printed by `node .claude/scripts/maestro-task-status.cjs runtime <worker|merge>`, chosen by `MAESTRO_WORKER_RUNTIME` (`docker` or not; read only through `isContainerWorker` in `docker-worker.ts`, `407`), stateless: the whole text on every call. Text: `apps/maestro/src/core/runtime-instructions.ts`; CLI glue: `runRuntime` in `plugin-entries/maestro-stop-instructions.ts`, so it rides the `maestro-stop-instructions` bundle.
- **Settled once per run.** A run is keyed `<agent_id>@<run start ms>` in session.json `settled_runs`. A resume keeps its agent id but is a new run, so it advances the plan again; both hook orders apply a loop-back once. The stop hook reads `settled_runs` only to skip its own interim and issue writes for a run already settled.
- **Reports are read by envelope.** Report envelopes are matched by nesting depth, and quoted same-kind envelopes are removed first. A `task-notification`'s report is its `<result>` body only (`357`, `notificationResult`): a HANDOFF line quoted in its summary is never the hand-back, and a report ending `HANDOFF: <label></result>` routes on `<label>`. No `<result>` element means no report. An unclosed envelope counts as cut: the hand-back is then read from the agent's transcript, else nothing is printed.
- **Never settled.** A review stop and a skill step are never marked by a hook (only by the model). An agent with no type, or one that is not a node of the recorded workflow, prints nothing and is not settled.
- **A workflow agent with no planned step (`401`)** (`@refactor`, `@backend` on the Tests workflow, a cold reviewer) is settled, blocking issues included, so an unrouted label prints `ASK:`. Its route starts from where the plan stands (the first unfinished step), not from its own step: an edge to a step at or before it resets from that step (a passed manager review stays passed); an edge to a later step becomes `route_target` (skips listed, a review stop first); `success` marks nothing, and a success edge to an unfinished later step routes there. An edge to another node with no plan step is kept as `plan.off_plan_target`: the hook, `next` and `plan-step` all name it, `WAIT:` while that agent runs, until any report of that agent clears it (`advanceOffPlan`, `clearOffPlanTarget` in `plan.ts`).
- **Loop-backs.** A loop-back follows the edge's target and lists the pending steps it skips, so the model decides whether to rerun them. A passed `manager review` survives a hook-driven reset. **A forward edge never passes over an unfinished `manager review` or `human review` (`357`):** the stop comes first and the edge's target after it, so `skips:` never names a review stop on a forward edge. `nextStepIndex` (`plan.ts`) and `currentReviewStop` (`human-review-gate.ts`) share this rule, so the printed route and the review gate agree.
- **`plan-step` prints the line too (`395`).** `plan-step <label> done|skipped` prints the same next-action line as `next` after it writes the plan, since a step the orchestrator finishes itself brings no report to the hook. `pending` prints none (a loop-back is routed by the report that asked for it). A `RUN:` after the manager review is the cold-review check.
- **Without the hook** (an older runtime), run `maestro-task-status.cjs next` after each hand-back.

**Review gate (`130`, `132`).** A second `PreToolUse` hook, matcher `AskUserQuestion|SendMessage` (`maestro-human-review-gate.js` in the plugin, `.cjs` project copy), gates both review stops. The current step is the first unfinished step of `plan` in `session.json`. The review file is `.claude/maestro-tasks/<task>.review.md` for round 1 and `<task>.review-N.md` after that. Round = 1 + `plan.loopbacks` + review stops (human or manager) already done (`currentReviewStop`); `plan-step <label> pending` increments the optional numeric `plan.loopbacks` (any loop-back, not only one at a review).

| Stop | Denied until the round's review file exists | File sections |
| --- | --- | --- |
| `human review` | `AskUserQuestion` | `## Changed`, `## Did`, `## Deviations from the ticket`, on a re-review `## Corrections since the last round` |
| `manager review` | `AskUserQuestion` (escalation, fallback) and a `SendMessage` whose `to` (minus a trailing `[ref]`) is the active task's epic manager | the direction brief (below) |

To learn the manager's name the hook lazily `require`s `./lib/maestro-epic.cjs` (`epicOfTask`, `readEpicState`); no epic or no recorded manager leaves `SendMessage` ungated, but a missing bundle (older install) is "unknown", and an unknown manager asks while the review file is missing (`190`). **Fails closed (`190`):** a session whose state records none of `workflow`, `active_task` or `plan` is not in a run and is never gated. A session in a run is asked (`permissionDecision: "ask"`, the user decides) when the gate cannot tell whether a stop applies: no plan, a plan with no step list, a review stop with no `active_task`, an unknown manager, unreadable state, a dangling worktree pointer, or the gate's own failure in a Maestro project. **Which project (`190`):** `gate-project.ts` is the one project-root walk, shared with `session-name.ts` and `hook-arbitration.ts`. Gates read every candidate root, so a hook fired from any folder in the checkout or a task worktree finds the session; the review file is accepted in the tasks dir of the session's checkout, the state's checkout or the main checkout. Logic is in `src/core/human-review-gate.ts`, exported through the `maestro-session` bundle. Orchestrator template Step 3 always records the plan and writes the review file before asking or requesting. An install moves a gate registered under the old `AskUserQuestion` matcher to the new one (`updateHookMatchers`, both installers), since `addMissingHooks` keys on event + script and would keep it.

**Manager review (`132`).** A `manager review` step is no longer run as a human review, except on escalation or fallback. The worker (orchestrator template Step 3):

1. **Fallback check.** No `active_task`, or `maestro-epic.cjs of` prints nothing and exits 0 (no epic), or exits non-zero (`303`: the tracker is missing, unparseable, or does not list the task; one stderr line names the tracker path or the task; retried once first) → the stop is a fallback, and the brief's `## Fallback to human review` quotes that stderr line and says the tracker could not be read, never "no epic". A refused call (denied, never ran) is not a fallback: retried once, then the orchestrator stops and tells the user. Also the named manager is not live in `ListAgents` (host workers only; `176`) → run the stop as a `human review`, the brief as its review file. `review-request` also prints this fallback for a task in no epic or an epic with no manager recorded, and so does a failed send.
2. **Brief.** The round's review file as a short direction brief: `## Goal`, `## Deviations`, `## Decisions`, `## Touches` (by name, never a diff), `## Sibling impact`, `## Questions`. No commit or suite result (`150`): the test and reviewer steps own that. On the fallback and escalation paths the stop is a human review, so the worker also adds `## Verified` to the brief. A re-request after a redirect opens with `Round <N>` and quotes the redirect note, each point with how it was addressed; that round checks only that the redirect was addressed.
3. **Request.** `maestro-epic.cjs review-request --task <t> --file <f>` refuses a file that does not exist or is not that task's review file, logs a `review` inbox entry `mNNN` with its `round` (the ticket's request count + 1), and prints the ONE `SendMessage` line for the manager. The same file again while it waits is a re-send, not a new round. `show`/`reports` list it until a verdict exists or a newer request for the ticket supersedes it; `ack` refuses an `mNNN`.
4. **Verdict.** `maestro-epic.cjs review-verdict --task <t> <on-track|redirect|escalate>`, run by the manager when it decides and by the worker on the reply; the second caller gets the recorded verdict back. It logs a `verdict` entry with `verdict` and `effective`.

| Effective verdict | Worker does |
| --- | --- |
| `on-track` | `plan-step "manager review" done`, continues the success path. Exception (`346`): a condition edge labelled `on-track, and <command>` runs that command on the first pass and is followed only when it prints the named output (the Backend workflow's cold review, `scripts/guard-diff-check.mjs`) |
| `redirect` | follows `manager requested direction change` to the producing agent with the note (which repeats the direction the manager added to the task file); the redirect leaves the stop unfinished, so it re-runs as the next round. No such edge → `escalate` |
| `escalate` | a `human review` inline at this stop, the manager's note added to the summary |

**Late verdict (`196`).** If the worker fell back to a human review (no live manager) and the manager
records a verdict for that stop afterwards, the verdict replaces the pending review and the success
path continues on it. The brief's `## Fallback to human review` section says whether the manager's
verdict id (`mNNN`) or the user's answer decided the stop. Who may decide is unchanged.

**The 1-redirect cap counts per ticket, not `plan.loopbacks`** (which counts every loop-back, a test one too). `MANAGER_REDIRECT_CAP = 1` in `epics.ts` (`150`, was 2); `reviewHistory` counts the ticket's `verdict` entries whose `effective` is `redirect`. With 1 recorded, the next redirect is logged `effective: "escalate"`, `capped: true`. The manager manages (`150`): it never reads the diff or code and never writes or corrects the implementation, except a small fix it makes itself in the main checkout (`plugins/maestro/skills/maestro-manager/references/small-fixes.md`) (design and confidence questions are answered from the worker's proposal, see `workers-and-landing`), redirects only for work contradicting the ticket, an epic decision or a sibling ticket (never style, tests, lint, commits or correctness), and records any direction in the task file. There is no `for @reviewer:` note. **A loop-back from a test or reviewer step does not reopen the check:** `plan-step <label> pending` (`planStepCommand` in `maestro-task-status.cjs`) resets every later step except a `manager review` already done and after the target; a stop named as the target still resets, and a redirect leaves the stop unfinished so it re-runs by itself. `plan.loopbacks` still increments, so review files keep distinct rounds. Code: `writeReviewRequest`, `recordReviewVerdict`, `reviewHistory` in `src/core/epics.ts`, exported through the `maestro-epic` bundle.

**Parallel tasks and the red-suite rule (`145`).** A task file may carry a `## Touched surfaces` section, written by `maestro-write-tasks.cjs` from the optional `touchedSurfaces` slice and placed before `## Blocked by`. An epic's `EPIC.md` holds a merge-plan table that `maestro-manager` records before it spawns workers. Neither is read by a hook. **No human review or reviewer round approves work with a known failing test** (the manager review is exempt since `150`: it checks direction only).

**One full verification, at the landing (`298`).** While a task is built, tested, reviewed, corrected and committed, agents run the type check and the affected tests. The project's full verification runs once, at the landing. The human review file's `## Verified` (also added to a manager brief on the fallback and escalation paths) and the Step 6 epic report name the commit, what was run on it and the result, and say `full verification green on it` or `full verification left to the landing`. Not run yet is not red and is never written as green. Manager approvals: `--suite affected-green` settles the commit and human-review stops (kept in the record's `suite`), the merge stop takes only `green` (`approvableSuite`, `manager-approval.ts`). Where the one run happens: `task-queue`'s landing sub-concept.

## Where the detail lives

| Sub-concept | Covers |
| --- | --- |
| `sub-concepts/hooks.md` | Every hook: event, matcher, script, exact effect. Why the container-era `SessionStart` is gone and what the two current ones (`113` name, `141` heartbeat) do. The two copies of every script and which one wins. The Step 0 traps. The starting-context budget and its tiers (`300`). |
| `sub-concepts/session-state.md` | `maestro.json` and the per-session directory (`064`): the file table, `log.jsonl`'s entry kinds, and how a caller resolves which session it is. |
| `sub-concepts/session-end-reasons.md` | Which SessionEnd `reason` values keep the session directory (resumable) and which remove it, how they were observed, the one rule both cleanup twins share (`077`), and the `session_end` log line a resumable end writes (`159`). |
| `sub-concepts/handoff-contract.md` | The four blocks `SubagentStart` injects, the three-tier `handoff_details` resolution, what the orchestrator does with a `HANDOFF:` line, and the near-miss label rule (`198`: a label that fits exactly one edge routes there, with its limits). Which starting-context parts are always inline (`300`). |
| `sub-concepts/channels.md` | `.claude/channels/` (`036`): how a route's payload travels, the per-task/session scope (`144`), the `run_id` stamp, retirement, the scribe lane's kept gap reports (`112`), the 14-day sweep, the restore of a delivery a restart cut off (`159`), and the absolute main-checkout paths a worktree session is shown plus the write guard's second base (`163`). The `.context/` spill folder and the by-path hand-off (`300`). |
| `sub-concepts/step-gates.md` | Injected context as a third delivery channel: the Step 1 gates (`032`), the Step 4 task-routing nudge (`046`/`047`), and the post-mortem prompt that is NOT part of it (`049`). |
| `sub-concepts/agent-resume.md` | Why a condition-edge loop-back resumes an agent instead of spawning one (`039`), why a resumed run's injection is five blocks shorter (`040`), and why a resume gets its payload by path because Claude Code drops its `additionalContext` (`088`), and why moved parts survive a resume (`300`). |
| `sub-concepts/herdr-relay.md` | The herdr relay for Docker workers (`217`): the in-container hooks and their state file, the event-to-state map, the `report-agent` / `release-agent` calls, the seams (state file, injected runner, async spawn, image layout 11) and the traps. `394`: a recorded manager's stored resume command with the channel flag (`maestro-session-name.js`, `manager-herdr-resume.ts`), its known limit and caveat. |
| `sub-concepts/team-meeting.md` | Team-meeting mode: the `session.json` `meeting` flag, what participants get and what's withheld, `meeting: true` log entries, the write guard's meeting dir, and how a meeting ends (`closeMeeting`, `meeting_leftovers`). |

## Common questions — where to look

| Question | Look at |
| --- | --- |
| Why does a renamed fork (a project copy such as `reviewer--cold-review`, or a forked `test`) get its template's handoffs, scribe lane or test hints? (`350`) | `roleOf` / `roleResolver(roleRoots(...))` in `fork-template.ts` reads the project's and the main checkout's `agent-forks.json`; the pair fallback is in `sub-concepts/handoff-contract.md` |
| Why does a confined agent (reviewer, refactor) get SKILL.md paths instead of skill names to load? (`358`) | `skillReadPaths` in `skill-resolve.ts` (the injected skill list and the refused `tools.Skill` text in `channel-write-guard.ts`); `tools.Skill` stays refused, see `guard-design`'s "The Skill refusal names SKILL.md paths" |
| Where does a workflow node's agent type come from? (`364`) | `nodeAgent` in `success-path.ts` (with `nodeById` and `nodeInstance`), the one lookup `handoff-routes.ts` and `handback-judge.ts` use. A dangling instance falls back to `node.instance`; `laterSuccessSteps` keeps its own fallback and `plan.ts` its own label lookup |
| Why didn't a subagent get its skills? | active workflow in this session's `maestro_sessions/<id>/session.json` (was `maestro-set-session-workflow.cjs` run?); the instance's `agent` must equal the subagent's `name`; the skill must be a real project skill |
| Why are the wrong skills injected? | likely no/mismatched active workflow → union across workflows (the injected `⚠️ warning` says so) |
| How do I change the orchestrator's behavior? | edit `.claude/skills/maestro/SKILL.md` **outside** the `Maestro:*` markers — the `STEPS`/`PRINCIPLES` regions are re-synced from the plugin template on every install/update; to change those for good, edit `templates/maestro/SKILL.md` in the plugin |
| My edit to the orchestrator's steps disappeared | it was inside a managed region and got re-synced. Move it outside the markers, or change the template |
| The HANDOFFS list is stale | run `/maestro-update` (re-renders from `maestro.json`) |
| A `loaded_skills` / node / start-skill entry names a skill that no longer exists | `/maestro-update` step 5 runs `maestro-stale-refs.cjs` (backed by `lib/maestro-skill-availability.cjs`) and reports dangling ids (including `skill-disabled` / `bundled-skills-disabled`, `142`: a skill the project switched off via `skillOverrides` "off", `enabledPlugins` false or `disableBundledSkills`, merged user < project `settings.json` < `settings.local.json`; one shared decision `skillDisabledReason` in `skill-availability.ts`, which the app's skill lists also use via `isSkillListed`/`readDisableRules`; unreadable settings fall back to "listed"); the stale-refs check itself reports an unreadable settings file (EPERM and the like, not missing or unparseable) as `unconfirmed` ids plus `unconfirmedNote` rather than dangling, because a plugin may be enabled in that file (`226`; precedence user < project < project local, `whyUnavailable` returns `null` for such an id, and the strict seed check `firstAvailableSkill` does not seed it); the same pass suggests plugins: a root `scribe.config.json` without `code-graph` enabled gets an enable hint, and a legacy `.claude/concept-skills.json` without `code-graph` enabled gets "install code-graph from its own marketplace, migrate via `/code-graph-install`". The design check a fresh seed names (the Step 1 design check: the Refactor workflow's lead and `/to-maestro-tasks`' start skill) is chosen by `seedSkillsFor` (`core/skill-availability.ts`) from `DESIGN_CHECK_CANDIDATES` (first available wins; today only `code-graph:use-code-architecture-design-check`), so a project without the plugin seeds no design check. Maestro itself hard-codes nothing else. |
| `/maestro-update` step 5 reports a plugin skill as `unconfirmed` ("cannot confirm, settings unreadable") though the plugin is installed, inside the Bash sandbox | Expected (`306`). The Linux sandbox hides `~/.claude/settings.json`, so it looks missing. `SANDBOX_RUNTIME=1` is the only signal; `maestro-skill-availability.cjs` (`readSkillSettings`, `sandboxed` argument) reads a missing user settings file as hidden only then, and only for plugins with a `scope: "user"` record in `installed_plugins.json` (`readInstalledPlugins`). Those go to `unconfirmed`, not `dangling`; a plugin with no record stays `dangling`. The `unconfirmedNote` `! node …` command re-runs the check outside the sandbox and settles it. |
| How do I turn Maestro off? | `/maestro-uninstall` (removes the Maestro hooks + session files); `--purge` to also remove the orchestrator skill + scripts |
| How did this session go / what could have gone better? | `/maestro-post-mortem` — `maestro-post-mortem.js` digests the invoking session's `log.jsonl` (read-only; `--session <id>` picks another, and with no id resolvable it lists the available sessions instead of digesting an arbitrary one) and the skill couples it with the main session's context to flag avoidable work, false checks, bad assumptions, and handoff issues, then proposes fixes. The digest has one row per `agent_id` (a resume's second dispatch entry is folded in; the last handoff wins), tallies a run's judged final stop under its issue kind (`contradiction`, `blocked`, `unrouted`, `missing_payload`; `missing` keeps `missing HANDOFF`) and lists every non-success outcome under Problems with the issue message, so a run that ended `success` without its route payload reads `missing_payload` (`169` follow-up), and reads an interim stop that was never finished from its `interim_settled` record (`169`), inferring a missing HANDOFF from the log alone only for a log with no such record (`160`). An agent on no workflow (its dispatch has no `offered_skills`, `172`) is a helper: an unfinished interim stop shows as `helper (no HANDOFF expected)` and stays out of Problems, while a helper that never stopped still shows `no-return` under Problems; a workflow agent that ends with no label is still flagged. Run mid-session (the log is wiped at `SessionEnd`). |
| Where's the install logic? | the `installing-maestro` skill — `installRuntime()`/`uninstallRuntime()` in `src/core` for the app, `plugins/maestro/scripts/maestro-{install,uninstall}.js` for the terminal path |
| How do I edit the graph without a session? | Open the project in the Maestro desktop app (`apps/maestro`) → `/workflows` for the canvas, `/rules` for rule placement. A save renders the orchestrator and applies rules in the same call. |
| A handoff payload wasn't delivered, or looks stale | check `.claude/channels/<scope>/<receiver>/<sender>.<n>.md` (round 1 is `.1.md`; later loop-back rounds are numbered, `361`) — undelivered if still there, retired to `.claude/channels/<scope>/.consumed/<receiver>/` if already read. Scope (`144`) is `task-<NNN>` from `session.json` `active_task`, else `session-<id8>`: a file in another scope, or in the legacy unscoped root, is never delivered to this session. Compare its stamped `run_id` (first line) against this session's own `session.json`; a mismatch means it will be *mentioned*, not inlined, until a matching run consumes it. A scribe gap report (`scribe/<sender>.<n>.md`, `112`) is the exception: delivered to every scribe until acknowledged. Full mechanism: `sub-concepts/channels.md`. |
| Why did a condition edge resume an agent instead of spawning a fresh one? (`039`) | `maestro-resume-target.cjs` found a `kind:"handoff"` log entry for that bare agent type this session and printed its `agent_id`. It prints nothing (cold `Task`) when there is no completed run yet, or when the active workflow maps that agent type to more than one distinct instance. |
| Why did a resumed subagent get so much less injected context than a first run? (`040`) | Working as designed — `hasCompletedRun()` found a `kind:"handoff"` entry for that `agent_id` already, so the skills/routing/protocols/report were skipped for a one-line reminder. And since Claude Code drops a resume's `additionalContext` entirely, the agent sees none of it — channel payloads reach a resume by path in the orchestrator's `SendMessage` (`088`). See `sub-concepts/agent-resume.md`. |
| A resumed agent says its channel file doesn't exist (`088`) | The orchestrator must name every `deliver: <file>` line from `maestro-resume-target.cjs` in its `SendMessage`; the file stays in the lane until that run's `SubagentStop` retires it (`session.json` `resume_deliveries`). A `missing:` line means the sender never wrote it — also queued as a `missing_payload` issue for `handoff-issues`. See `sub-concepts/agent-resume.md`. |
| A subagent got a "team meeting in progress" notice instead of its routing, or a write was blocked outside `meeting/` | this session's `session.json` has a `meeting` listing that agent type. Starting a workflow (`maestro-set-session-workflow.cjs`) or `maestro-team-meeting.cjs end` removes it. See `sub-concepts/team-meeting.md`. |
| Why does a hand-edited config's duplicate agent type show up as a banner / stderr warning / install report line? (`041`) | `apps/maestro/src/core/config-validate.ts`'s `duplicateAgentTypes(cfg)` — a pure validator reporting two **placed** instances in one workflow sharing a bare agent, never auto-repairing. `validateConfig` runs it with `generatedStepIssues` (`351`: a named step whose agent file is missing or misnamed) at the app's config load and in `install.ts`; `/maestro-update`'s render reports both too. See `maestro-config-model` (apps/maestro's `.claude/skills`) for where each call site computes it. |
| A gate (approval, human review, worker question) denies with "cannot be confirmed" / "no maestro.json is trusted" (`289`) | `gateProjectConfig` (`gate-project.ts`) returned `refused`: see "Things that bite", first bullet. |

## Epics and the manager (`084`)

A task can belong to an **epic**: related tasks that several `/maestro` sessions run at once, coordinated
by a resumable `maestro-manager` session (a published skill, not a hook or an agent). What changes
inside a worker session, and only for a task that has an epic:

- **Claim records the session name, and the CLI fills it in (`113`).** The `maestro-session-name`
  hook names every Maestro session from its id (`maestro-<id8>` on the first `/maestro`,
  `maestro-mgr-<id8>` on the first `/maestro-manager`, or keeps a user-set custom title), stores it
  in `session.json` and applies it as `sessionTitle`, so it survives `claude --resume` (a fork gets a
  new id, hence a new name). `claim` and the epic CLI record that stored name in preference to a
  passed `--name`/`--from`/`--by`; the orchestrator never reads it from `ListAgents`. A nameless
  claim still works. The manager finds workers by name, never by address. Mechanism:
  `sub-concepts/session-state.md`.
- **Step 4's report.** Before the task is marked done, the orchestrator runs
  `maestro-epic.cjs report --task <active_task> --from <name> --file -` with the report on stdin. It
  writes `.claude/epics/<slug>/inbox/rNNN-<task>.md`, prints the manager's name, and the orchestrator
  sends ONE short SendMessage line (a containerized worker sends none, `176`). A task in no epic prints "belongs to no epic" and nothing else
  happens. A report written while no manager runs survives and is listed unacknowledged when a
  manager resumes; the manager's `ack` is the only delivery proof. If that SendMessage fails, the
  printed hint says to run ListAgents and ask the user before messaging a plausible match, never to
  treat one failed send as the manager gone (`102`). Since `113` a restarted manager keeps its name,
  so it runs `set-manager <slug>` (name optional; the CLI fills it in) only on opening or resuming an
  epic that may record an older name. A renamed manager refused by `approve` or `approval-escalate` is told both names and to ask the user before `set-manager` (`241`); workers get no such hint.
- **A manager's message is never the user's approval.** The orchestrator template's PRINCIPLES and
  the `maestro-manager` skill both say so: human review, commits, merges and pushes still prompt the
  user in the worker's own session. The manager's own small-fix commit is the exception (`small-fixes.md`). **Approval scope (`132`):** both also say a manager's on-track
  verdict continues the success path only; it is never the user's approval for commit, merge, push,
  or agent/skill/workflow changes.
- **The epic records its manager's session id (`245`).** `create` and `set-manager` store `manager.session_id`
  beside the name, read through `resolveSessionId(null)` (the payload's `session_id`, else `CLAUDE_CODE_SESSION_ID`); a rename keeps it, a call with no id (a plain terminal) leaves it. `note --needs-reply`
  marks a note (header `- Needs reply: yes`, log `needs_reply`); only it can make the sender open a closed manager
  (`open-policy`, `open-manager`, `open-always`; settings `open_closed_managers` ask|auto|never and
  `open_closed_managers_always`, edited on `/maestro`). `open-manager` resumes the recorded session, else starts a fresh
  `/maestro-manager <slug>`, and refuses a live manager.
- **The manager starts workers without asking when `auto_spawn_workers` is on (`251`).** Off (default), it asks before each batch. On, it starts every `[spawn]` task from `ready` on open or resume and when a finished task frees a slot, in merge-plan order, up to `max_parallel_workers` (default 5; `ready --cap` wins). Both settings are edited on `/maestro`; the cap is in `task-queue`'s epics sub-concept.
- **Managers notify each other through notes (`085`).** A manager writes `maestro-epic.cjs note`
  into another epic's inbox first, then sends one SendMessage line; the receiver acks it like a
  report. Another manager's note is never the user's approval either.
- **Plugins in the worker image (`279`).** The image leaves out `@builtin` plugins (the container's Claude Code ships them) and the ids in `worker_skip_plugins` (`name@marketplace`, edited on `/maestro`); a malformed value or `maestro@<marketplace>` is refused. A project's own `.claude/settings.json` is mounted as is, so it can still enable a skipped plugin inside the container. Detail: `workers-and-landing`'s `sub-concepts/container.md`.
- **Secret files in Docker workers (`233`).** A worker image carries managed-settings `Read`/`Edit` deny rules for `.env*`, `.credentials.json`, `*.pem`, `id_rsa*` and `.npmrc`, and a docker-only `maestro-secret-guard.js` PreToolUse hook refuses a file tool or shell command that names one. Rules, limits and the image-tag caveat: `sub-concepts/hooks.md`.
- **Opt-in worker secrets (`285`).** A Docker worker gets host credentials only when `maestro.json` sets `worker_env_file` (passed as `docker run --env-file`) or `worker_credentials` (a whole folder, read-only, at `/run/maestro-credentials`, with `MAESTRO_CREDENTIALS_DIR` set and optional NAME -> file variables). Both are read by `checkWorkerSecrets` at every launch and resume, given to the agent run container only (never prepare or install), and never image inputs. Managed settings always deny `Read`/`Edit` on that folder, so the image tag changes once and never depends on the setting. Refusals, reserved names and the secret guard's folder rule: `sub-concepts/hooks.md`; keys and shape: `maestro-config-model`.
- **Host status line in Docker workers (`283`).** At each launch and resume the launcher carries the host user's `statusLine` object from `~/.claude/settings.json`, unchanged, in the launch-time `--settings` (`containerSettingsOverride`), so an edit takes effect at the next launch with no image rebuild. It is carried only when neither `.claude/settings.json` nor `.claude/settings.local.json` of the main checkout has a `statusLine` key; if either cannot be read, none is carried and one launcher line says so. Only `~/.claude/settings.json` is read (not `CLAUDE_CONFIG_DIR`), and no other user setting is carried by this route. A malformed or unreadable user file, or a `statusLine` that is not a `command` with a command, means no status line and no notice. The command is an argument of `docker run`, so it is visible in the host's process list: do not type a secret into it. A command that names a file under the host home is still carried, and the launcher prints one line naming that path as not available in the container. jq is in the image's base packages and the image layout is 12 (was 11), so existing images are rebuilt once. Code: `core/worker-status-line.ts` (`hostStatusLine`).
- **Workers can run in Docker (`175`).** With `worker_runtime: "docker"` in `maestro.json`, the spawn list
  launches each worker in a per-project container. The worker runs the same `/maestro` command, but its
  container mounts the main checkout read-only except its shared `.claude/` folders (`256`), authenticates with a worker token instead of the
  host login, and never gets the herdr socket. `184`/`186`: its claude starts in its task worktree (`292`) with a `--settings` override that turns the Bash sandbox off and adds the worktree as a working directory (its hooks and protections come from the launch's managed settings file and the same override, `406`), and the mounted settings copies drop the read block (a `true` in any settings scope wins, so no override can lift it; the container is the read boundary), and a missing image names which tag inputs changed since the project's newest labelled image. `176`: such a worker reports through the inbox, which the manager's `maestro-epic.cjs watch` loop picks up; `221`: the host's `review-verdict` and `merge` type a `[manager message]` line into the worker's recorded herdr pane through `worker-delivery.ts` (`deliverToWorker`, with an injected pane runner in tests) and say plainly when they could not; `326`: any other manager message goes the same way through `maestro-epic.cjs send --task <task.md> --file <message file>` (`sendToWorker`), never a hand-typed `herdr pane run`, which the approval guard refuses; `merge` also marks the matching merge-request report acknowledged, and in a container `review-verdict` only confirms the host verdict file. The watch lines name the report type, task and stop and say to run `reports <slug>`, and the watch ends with a re-arm line; the worker image carries the user's enabled plugins, and `run` refuses an image missing one. `179`: the image also carries the project's pinned package manager, python3 and test browser, so `verify_command` runs inside it; a containerized worker asks, once and before its commit stop, for exactly `pnpm --dir <its task worktree, absolute> refresh:runtime` on the host (`258`; plain `pnpm refresh:runtime` would refresh main), through the manager under manager approval or in its own pane otherwise, waits, re-runs the parity test and the affected tests (not the full verification, `298`), and only then sends the commit request green. `258`: the host merge's lock wait names the holder when `landing.lock_files` records one (kind of run, concepts, start time, pid). `180`: workers run with `--init`; the image carries the `maestro.worker.project` label and is image layout 7 (no `.claude/epics` in its marketplace copy); the manager records a confirmed-stopped worker with `maestro-epic.cjs finish-worker` and clears stopped containers and superseded images with `maestro-worker-runtime.cjs prune` (exit 1 on a refused removal or failed query, each named; exit 0 when Docker is absent or unreachable). `263`: the /maestro page's **Prune** button (beside Prune dry run) asks first, then runs `prune --build-cache --json`: this project's old images and stopped containers under the usual rules, then `docker builder prune -f`. The dialog warns that the build cache is shared by every project on the machine. `--json` ends the output with one `MAESTRO_PRUNE_REPORT` line (a `PruneReport`, `types.ts`) that the card reads. The card labels each number with its source: removed items; space freed (image bytes plus the cache total Docker reports); space left as host disk free space (the volume holding Docker's data); `docker system df` totals as reported by Docker. An unreadable value shows `unknown`. With Docker missing or stopped (`docker: "missing"` / `"not-running"`) nothing changes and the card says so. The prune takes the image lock, so it waits for a build. Docker Desktop's virtual disk may not shrink on the host straight away, so host free space can lag. The in-container inbox-write prompt is unverified and left for task 177's Docker run. `256`: the whole main checkout is mounted read-only, with only the shared `.claude` folders (maestro-tasks, epics, managed-tasks, channels, maestro_sessions, maestro-metrics, logs) writable as whole folders, the task worktree writable, and `MAESTRO_WORKER_WORKTREE` naming where a refused write should go; the scribe stamp lands in the worktree because (`292`) a Docker worker's claude starts in its task worktree, whose folder is its `CLAUDE_PROJECT_DIR`, so the injected note says to pass no `--root` (it still names `--root <worktree>` for a session that moved into a worktree from main). `189`: `.git` is mounted read-only with its object, ref, `logs`, `lfs` and `rr-cache` directories writable again, so a stale container view cannot rewrite the host's index or `HEAD`; `281`: `.git/worktrees` is read-only with only the worker's own `.git/worktrees/<name>` writable over it, the agent's container never gets it writable (only agent-free prepare and install steps, while the own entry is missing), the launcher fails rather than start the agent without its entry, and `GIT_CONFIG_*` sets `gc.worktreePruneExpire=never`; `merge` and `switch-back` refuse in a container and the host runs them. Mounts and what is still unverified: `task-queue`'s
  `sub-concepts/epics.md`.

- **Herdr sidebar for Docker workers (`217`).** The worker's own `claude` writes its state through hooks
  in the container (`herdrHookSettings()`, script `herdr-state.cjs`) into a state file in the already-mounted
  kept-conversation folder. The host launcher polls that file and relays each change to herdr
  (`report-agent`, then `release-agent` on exit). The container still gets no herdr socket or binary. The
  launcher starts `docker run` asynchronously so it can keep polling. Design, state mapping and seams:
  `sub-concepts/herdr-relay.md`.
- **Resuming a stopped worker (`188`).** A containerized worker keeps its conversation in a per-worker host folder mounted over its private home, so `run --name <worker> --resume <task.md>` continues the same session in its task worktree. Its Code Mode comes from the kept conversation's saved value (`264`), then the worker record, then `maestro.json`. A fresh session may adopt the task's registered worktree (keyed on the task and branch, not the worker name) only when no live session holds it. Detail and what is unverified: `task-queue`'s `sub-concepts/epics.md`.
- **Docker worker safety (`191`).** A containerized worker cannot move the host's branch refs through git (a `reference-transaction` guard plus read-only default-branch refs). That covers git only: a process that writes a ref file directly, or turns hooks off, gets past the hook, and the default branch's ref file is read-only only when `origin/HEAD` names that branch and the file exists at launch. Docker is the isolated runtime; a host worker is not isolated (`guard-design`'s probe record). A stale `status.json`, epic `state.json` or task body is never written back from the old view: `done`, `post-mortem-add` and `approval-request --unreachable` work from the copy the file's stamp carries (`391`), and any other shared write, or a stamp with no valid copy, is refused; a hand edit to a task file needs a host `maestro-task-status.cjs sync` (`200`). A containerized worker's other writes on a stale view are new files: inbox pointers, `.claude/epics/<slug>/.verdicts/<id>-<task>.json` (gitignored) and, for `tested`, `.tested/<task>.json` (`385`). Rules: `task-queue`, "Stale container view (`221`)". Its done report counts only its own commits after a rebase or a `git merge` of main. `199`: a rebase or reset may print a `packed-refs.lock` read-only error, which is expected; the guard's `aborted` state removes the leftover `CHERRY_PICK_HEAD`/`REVERT_HEAD`/`REBASE_HEAD`/`AUTO_MERGE` files. Limits and what is unverified: `task-queue`'s `sub-concepts/epics.md`.
- **Compose services for a Docker worker (`287`).** `worker_services` in `maestro.json` names compose services Maestro starts per worker. `apps/maestro/src/core/worker-services.ts` owns the lifecycle: start at launch and resume (failure stops what started), stop on a normal exit (containers and volumes kept), remove in `finish-worker` and `prune` (containers, volumes, networks). The compose file always comes from the main checkout. Detail: `workers-and-landing`'s `sub-concepts/container.md`, and `task-queue`'s `sub-concepts/epics.md`.
- **Docker worker merge (`288`).** A Docker worker's `merge` runs only git on the host (no verify_command, no landing.regenerate, no project command, hooks and fsmonitor off) and trusts the worker's own recorded full-suite run (`tested`, in the epic `state.json`) for the exact commit that contains the default-branch SHA the manager handed over with `merge-turn`; one worker holds the turn at a time and the worker brings that SHA in by merging it, never by a rebase, in one order: commit approval for the branch's current commit, merge of the handed commit, `tested`, merge approval. `297`: the landing gate judges that one merge (`git -C <worktree> merge <sha>`, alone in the call) as a commit stop (`merge-turn-gate.ts`; limits in `guard-design`). The choice of path never comes from files the container can write: the host launcher writes a launch record under `~/.config/maestro/launches` (outside every mount) and a missing record never turns a host merge into a Docker one (the epic's worker record saying docker also selects it; an unreadable record refuses). Host-run file changes need the user's recorded answer; red suites are routed by the failure table (manager skill) and a count per task. The `tested` record is the worker's claim: a false one can put broken code on the default branch, never make the host run code. A worker launched before this change has no launch record, so its runtime comes from the epic record; a worker that also forges that record keeps the host path until it is relaunched with `run --resume`. The one project command a Docker merge may run is the default branch's `landing.worktree_teardown` (`284`), read from its committed config (the main checkout's file for a project that does not track `.claude/maestro.json`). Detail: `task-queue`'s `sub-concepts/landing.md`, "Docker worker's merge".
- **Worktree registrations (`281`).** `sync`, `worktree`, `worker-worktree` and the epic `ready` view report a task folder whose `.git` points to a deleted admin directory, with recovery commands (detail: `task-queue`'s `sub-concepts/epics.md`, "Broken registrations"). The worker's own admin entry is accepted only when its name equals the worktree folder name AND its `gitdir` back-pointer resolves to that worktree's `.git`; otherwise the launcher refuses (fail closed), and so does a git numeric-suffix collision name.
- **Container dependencies (`216`).** A Docker worker's launcher first runs `worker-worktree` in a throwaway container (git refuses a worktree over a non-empty mount point), then mounts container-only `node_modules` folders (`~/.cache/maestro/worker-modules/<project>-<hash8>/<worker>/<root or package path>`) over every workspace package and installs from the lockfile (pnpm: a `maestro-pnpm-store-<label>` volume shared by the project's workers; yarn and npm get no store volume), so `just verify` runs in the container without touching the host's macOS-built `node_modules`. The image installs `rust-just` when the project has a justfile (image layout 9). `finish-worker` removes the worker's modules folders. `MAESTRO_WORKER_NO_INSTALL=1` opts out. `329`: a prepare whose output holds a `worker worktree for <task> is NOT ready: <why>` line stops the launch before install and container (`prepareNotReadyReason`, `prepareRefusalMessage`; detail in `workers-and-landing`). Any other failed prepare, or a failed install, prints a `maestro worker:` line and the worker still starts, possibly without dependencies. Timings are unverified. The `rust-just` pin is 1.59.0 (`261`, newest on npm on 2026-12-07), to be confirmed by a host image build running `just --version`. A project's own `worker_image` (extra apt packages, a pinned Rust) and its rebuild rule are in `sub-concepts/hooks.md` (`262`).
- **Worker launch (`201`, `204`).** A host worker starts inside its task worktree (the manager runs `maestro-task-status.cjs worker-worktree <task>` first, which makes the worktree and writes its commit grant into the worktree's own `settings.local.json`), and its orchestrator adopts that worktree. This is separation, not isolation: a host worker is not isolated from the main checkout, and the commit grant is not a boundary (`guard-design`'s probe record). On Linux the grant also excludes the `maestro-advance-branch.cjs` helper from the sandbox (`218`): it runs from the installed plugin, and prepare grants it only when no folder the worker can write holds that file. After a plugin update, prepare must be re-run (see `task-queue`'s `sub-concepts/task-claims.md`). `244`: in an ignored-mode install git ignores the task file and `.claude/`, so `worker-worktree` copies both into the worktree (the ignored runtime the worker's session needs), and prints `NOT ready` when it cannot. `265`: it also copies the git-ignored paths listed in the project's `.worktreeinclude` before the commit grant is written (task-queue's `sub-concepts/task-claims.md#worktree-include-265`). No launch sets `CODE_GRAPH_AUTO_UPDATE` any more; workers need code-graph 0.3.58 or later. A containerized worker's report goes to the epic inbox alone; it never sends `SendMessage`. Detail: `task-queue`'s `sub-concepts/epics.md`.
- **Worker questions (`250`).** A covered Docker worker (`manager_approval`) sends its non-approval questions to its epic manager, not the user: `maestro-epic.cjs question` writes an inbox entry `qNNN`, the manager records the reply with `answer`, and the worker reads it back with `answer-check` (the reply also lands in the task file's `## Manager answers`). `maestro-worker-question-gate.js` (PreToolUse, `AskUserQuestion`) refuses any other question from such a worker and files each one itself (`338`, `worker-question-filing.ts`), so the worker runs no `question` command; a filing failure keeps the refusal text. A covered worker's unroutable HANDOFF label or `blocked` verdict goes to the manager the same way. Host and uncovered workers are unchanged, and an answer is never an approval. Before the claim (`398`), the same hook judges a containerized worker found only by `MAESTRO_WORKER_BRANCH`: a refused config denies, a covered worker's question is filed, an unknown or uncovered worker is allowed. A question a worker leaves as plain text in its pane is still NOT enforced. Detail: `task-queue`'s `sub-concepts/epics.md`.
- **Manager plain questions (`266`).** With `manager_plain_questions: true` in `maestro.json`, an epic manager asks the user in plain text, not the question menu: `maestro-manager-question-gate.js` (PreToolUse, `AskUserQuestion`) refuses the menu from the manager's session, and the approval-escalation question keeps its menu because the human-review gate signs approvals only from one. Logic is `core/manager-question-gate.ts`. Detail: `task-queue`'s `sub-concepts/epics.md`.
- **Relay shortcuts (`338`).** Four changes save a turn per hop and move no approval. `approval-request --file <file>` names the round's review or report file in the request. `review-verdict --note <file>` is required on the host for a new redirect or escalate and is stored with the verdict. `reports` prints a short entry's body inline (at most 30 lines and 1500 characters, else a pointer to the file). A done report needs no reply. The recording hook's line starts `RECORDED (approved):` or `RECORDED (rejected):` for a recorded answer and is the go-ahead to tell the worker; a rejected answer's line never reads as accepted or approved. `approval-request --file` stores the path resolved against the worker's project folder, so the manager in the main checkout opens the worktree's file. A `REJECTED` line from `approval-request` is the previous round's decision: the new request is still filed and the worker waits, never asks again. Without that line the worker runs `approval-check` as before. `approve` and `review-verdict` type their line into a Docker worker's pane through `deliverToWorker`, which refuses a finished worker, the caller's own pane and a pane shared with another unfinished worker. `answer-check --id <qNNN>` reads one question.
- **Manager approval (`177`).** Opt-in `manager_approval: true` in `maestro.json`. For a containerized worker only, the epic's manager approves the human-review, commit and merge stops through approval records in `~/.config/maestro/approvals/` (mounted read-only in the container). A fixed escalation list still goes to the user, who answers in the manager session; the PostToolUse `AskUserQuestion` hook records that answer. Two escalations in one `AskUserQuestion` call are each recorded (`221`). Host workers ask the user unless `approvals_in_manager` is on (`194`, below). Detail: `task-queue`'s `sub-concepts/epics.md`.

- **User-answered approvals (`194`).** Opt-in `approvals_in_manager: true` in `maestro.json`, recorded per worker at launch beside `manager_approval`; it applies to host and containerized workers alike. Each worker gets an `approvalRoute` (`manager-approval.ts`): `ask-here` (the worker asks in its own session), `ask-manager` (the user answers in the manager session) or `manager-judges` (`manager_approval` covers it). A user's answer is an Ed25519-signed record, written only by the recording hook from the manager session; the private key is in `~/.config/maestro/keys`. `maestro-approval-guard.js` (`core/approval-guard.ts`) denies any session's touch of the records and the key, except the manager's own `approve`, `approval-escalate` and `send` calls, counted as used only in their narrowed forms (`221`). `228`: the guard judges what a call DOES. A Write, Edit or MultiEdit is judged by its target path alone (the records or key directories); the text inside any other file is never scanned, so a test file may mention the manager-only words. A Bash or REPL call is judged by what it runs, and a file it runs through an interpreter (node, bash, sh, python, ruby, perl and the like) is read at that moment and judged the same way, so a script written earlier and run later is still caught where it runs. Only the plugin's own shipped files are exempt from that reading: the REAL epic CLI (its text holds the dispatch table and the library calls the CLI makes itself, so a worker's `report` or `approval-check` through node is allowed) and, since `257`, `maestro-sandbox-allow.cjs` and `maestro-install.js` (the sandbox script holds the manager-only commands as sandbox entry values and the installer names the recording hook, so `/maestro-update`'s dry run and install were refused from an ordinary session). The two are exempt only when the file run IS the shipped copy (same real path as, and the same bytes as, the one beside the guard or in the scripts folder of the installed maestro plugin named by `~/.claude/plugins/installed_plugins.json`, which is how a project-local guard copy finds them) or, since `260`, the same file in a local-directory marketplace's source folder when it also equals the installed cache copy and its `lib` folder matches (rule and refusal text: `sub-concepts/hooks.md`); a copy elsewhere or an edited file with the same name is judged by its text, and the refusal names the script and the failed check. The exemption is by file, so it also covers `--apply`; whether that write runs unattended is the settings permission's call, not the guard's. "Real" means byte-identical to the CLI or library bundle that ships beside the guard (found only in the guard's own folder, its parent and its lib sibling, never in an ancestor such as the project root and never in the call's folder, which a session can fill; a lookalike there is judged); a file merely named like the CLI is judged like any script, and a project copy from an older plugin version differs, so it is judged until the runtime is refreshed. A comment is dropped only where it is certainly one, by the file's language (a block comment opening a line or a line that is only `//` in a js, cjs, mjs or ts file; a line that is only `#` in a py file; nothing in perl, ruby, php, lua or any other file, where a double-quoted string can span lines) and only in a text with no template literal, triple quote, heredoc, backslash-continued line, carriage return or Unicode line or paragraph separator (those also end a comment line); any doubt leaves the text whole, so a string holding a comment marker cannot hide a call. `231`: in a Docker worker whose own protections hold (the approvals folder refuses writes and the signing key cannot be read, both checked by the guard itself), the text checks are off and only the path checks stay on; since `237` the launcher always mounts the approvals folder and a refusal given while the text checks are on names which check failed; see `sub-concepts/hooks.md`. Remaining limits: a script run directly (not through an interpreter) is not read, an `$` in a script path is not read, and the two known limits below. The text scan is the WEAKER layer: the epic CLI's own check is the real boundary, since the manager-only commands refuse any call from a Claude Code session whose stored name is not the epic's recorded manager (a session with no stored name too; only a call with no session id, the user's own terminal, passes), and write no record. A worker has its own recorded name and the manager records its own, so they can be told apart. Known limits, not fixed: a script that builds the command from pieces, and code a test runner executes without the call naming its file, are not seen by the file-reading rule; the CLI's session check still refuses them at the command, and that check covers only the manager-only subcommands. Fails open: a script that is missing, unreadable, not a regular file, over 1 MB, or whose path contains a `$` is not judged. The review gate also covers the commit and merge prompts, classified by shape. A host worker falls back to asking in its own session when no open session records the manager's name (`isManagerSessionLive`, `epics.ts`); a containerized worker cannot detect a dead manager, so it waits until `maestro-epic.cjs approval-request --unreachable`.

- **Worker image lock and readiness (`181`).** One per-project lock, under the project's workers cache (`271`, `.locks/`), serialises `image` and a real `prune`; `prune --dry-run` takes none. The gate reads each worker's recorded `manager_approval`, not the live value. Detail: `task-queue`'s `sub-concepts/epics.md`.

- **Host worker merge turn (`315`).** A recorded, unfinished host worker (no container) takes the same merge turn as a Docker worker when its branch conflicts: no host rebase. Its six steps are commit approval, `git switch --detach`, the exact handed merge, the `218` advance-branch helper (the sandbox cannot set the branch ref, so the helper fast-forwards it), `tested --base`, and merge approval. The landing gate accepts the handed merge on `task-NNN`, or on a HEAD detached exactly at the branch's tip, only while the task holds the turn. A host worker's approvals stay the user's. A plain session's task with no recorded worker keeps the host rebase steps. Detail: `task-queue`'s `sub-concepts/landing.md`, "Host worker's merge turn".
- **Epic end scope and task clean-up (`210`).** The epic end boundary's scope comes from each merged task's landing commit, with bookkeeping paths excluded; a task with none falls back to its touched surfaces. The base is recorded on the epic's first claim. `mark-merged` removes the task's worktree and branch through the same clean-up `merge` uses, keeping the branch with a `branch -D` hint after a squash or rebase. `238`: both keep the worktree and branch while the task's worker is still recorded in the epic (its session log is there until the post-mortem), and `finish-worker` removes them; a docker launcher records its herdr pane (`--pane`, else `HERDR_PANE_ID`, that herdr sets it is unverified) on a resume as on a first launch. A host refusal whose cause is on the host or in the main checkout (ignored paths, a lock, a staged file) does not message the worker; only a refusal the worker can fix on its branch, such as a dirty worktree, does (`238`, `task-queue`'s `sub-concepts/task-claims.md`).

- **Landing cleanup and image prune (`282`).** `merge` and `mark-merged` delete a clean task worktree's git-ignored files before removing it, and stop on an empty read-only `.git/config.lock` (a sandbox placeholder) only when the run writes `.git/config` (`388`: deleting a branch with a config section, or a `worktree` recording an upstream; never `sync` or a Docker merge), after a bounded wait, naming a running sandboxed command first and the `rm -f` last, never deleting it. A landed task's container `node_modules` are removed by the mark each one carries. A worker image rebuild prunes this project's superseded images afterwards; it never prunes the Docker build cache, which the build names as `prune --build-cache`. Detail: `task-queue`'s `sub-concepts/task-claims.md#landing-cleanup-282`.
- **The doorbell wakes an idle manager (`246`).** The plugin's `.mcp.json` starts a channel MCP server, `epic` (`scripts/maestro-epic-channel.cjs`). The manager calls its `watch_epic` tool once with the epic slug. The server then polls that epic's inbox every 5 s (`MAESTRO_CHANNEL_POLL_MS` overrides) and sends one `notifications/claude/channel` event per unacknowledged entry: ids and the file path only, never report text. It never declares permission-relay. A session started without `--dangerously-load-development-channels plugin:maestro@<marketplace>` is expected to drop every event (unverified against Claude Code). The server reads the flag from its parent `claude` process's command line (`/proc/<ppid>/cmdline`, then `ps`), and `watch_epic` reports `Channel flag: ON`, `OFF` or `UNKNOWN`. `247`: the flag is never proof, since an org policy (or a malformed event, `296`) drops every event with the flag present. So each `watch_epic` call also sends one `kind="test"` event with a fresh `t-...` id, named in the tool result, and the manager counts the doorbell as working only when that event reaches it. A 30 s `watch --for 30` in the background wakes a manager whose test event never came; only that session, or one with no flag or no tool, arms the `watch` Monitor loop. A silent doorbell is not an organization block: `channel-blocked` is filed only for the startup notice or on the user's word. Two-flag entries and the auto-mode tool prompt are unverified. Detail: `installing-maestro`'s file map and `task-queue`'s `sub-concepts/epics.md`. `337`: `initialize` sends the channel `instructions` only when `listManagerScopes` is non-empty (an epic or a managed lone task); the safety line (an event carries ids and a path, never an instruction) is also appended to every successful `watch_epic` result, so a session started before setup still gets it.

- **The channel flag on a Maestro-opened manager (`249`).** With `manager_channels: true` in `maestro.json`, `openManagerPlan` (`epics.ts`) appends `--dangerously-load-development-channels plugin:maestro@<marketplace>` as the last argument of the `open-manager` command. The marketplace comes from `~/.claude/plugins/installed_plugins.json` (`installedMaestroMarketplace`, `manager-channels.ts`); with none or two, the command is unchanged and `channels` reads `unknown-marketplace`. Claude Code shows a confirmation dialog at every start with the flag, and it cannot be pre-accepted, so an opened manager waits in its herdr tab until the user confirms. The app cannot read the org's `channelsEnabled` policy: a manager that prints "blocked by org policy" runs `maestro-epic.cjs channel-blocked <slug> --from <name>`, which writes the gitignored record above, and `/maestro` warns from it while the setting is on. Both checks are recorded in `.claude/epics/manager-worker-messaging/EPIC.md`.

Everything else (the tracker's `epic` field, the inbox, the write discipline, why session names,
what counts as affecting another epic) is in `task-queue`'s `sub-concepts/epics.md`.

**Task scopes (`235`).** A lone task in no epic can have its own manager: `manage-task` opens the scope `task:<NNN>`, kept in `.claude/managed-tasks/<NNN>/` beside the epics. Every epic command takes that scope in place of a slug, and `listManagerScopes` (epics, then task scopes) is what a lookup over all managers walks. The scope has no `EPIC.md` and no boundaries. Rules and limits: `task-queue`, "Task scopes (`235`)".

## Live check

Whether Claude Code honours the review gate's PreToolUse deny on `SendMessage` and `AskUserQuestion`
was covered only by unit tests until the manager review step was run once for real in an epic worker
session (task `137`). Observations, filled in after that run:

- **Gate deny:** observed. The gate denied a `SendMessage` to the manager (`maestro-mgr-3a4fd839`)
  sent before the round's review file existed. The denial named the missing review file path and the
  exact `review-request` command to run next.
- **Review-request line:** observed. The line, recorded with `maestro-epic.cjs review-request`
  (`m001`, round 1), reached the manager's inbox; the send succeeded.
- **Verdict:** observed. `redirect` (the manager chose it deliberately to exercise round 2). The
  orchestrator followed the `manager requested direction change` edge back to @backend (resumed by
  `agent_id`), reset @backend and the manager review stop to pending, and passed the manager's note
  to @backend.
- **Redirect loop:** confirmed. The round-2 request said "Round 2", quoted the manager's note and
  used `.review-2.md` as its review file; `m002` got verdict `on-track`.
- **Surprises:** @backend could not write its channel file from the worktree (permission
  classifier), so the orchestrator wrote it as the worktree procedure describes (reported as an epic
  finding). Expected, by design: the manager recorded the verdict itself, and whoever runs
  `review-verdict` second gets the recorded verdict back ("already recorded").

### Task 154 run (four open checks)

- **AskUserQuestion at a human review (before the review file exists):** observed. At a human
  review stop with no review file, the orchestrator called `AskUserQuestion`. Claude Code honoured
  the PreToolUse deny and the question was not shown. The denial said: "Human review round 1: the
  review file is missing. Write `.claude/maestro-tasks/154-….review.md` first, with the sections
  `## Changed`, `## Did`, `## Deviations from the ticket` and, on a re-review, `## Corrections since
  the last round`. Then print the full summary as text above the question … and ask with
  AskUserQuestion …" (tail abbreviated).
- **Worktree channel write:** observed, write succeeded. Allow rule in effect: project
  `.claude/settings.json` `permissions.allow` `Write(/.claude/channels/**)` (the rule `197` replaced with `Edit`; no rule was removed; a
  settings change would be needed to isolate it, and none was made). A worktree agent wrote
  `.claude/channels/task-154/probe/worktree-probe.1.md`. One clean write is evidence, not proof:
  the denial is intermittent, so a single success does not show it is gone.
- **Add-step modal and workflow canvas:** OBSERVED BY THE USER, not the session. The user looked at
  the real desktop app window and reported yes to each of: the Agent, Skill and Review kinds; Human
  as the default review with Manager as the alternative; the wider modal; the modal resetting on
  open; the node actually being added (the user then undid it); and a `manager_review` node on the
  canvas. The session did not look at the window; it read the code only to know what to expect.
- **Resume a finished agent (tasks 151 and 153):** partly observed. The orchestrator resumed this
  finished agent by `agent_id` via `SendMessage` for a read-only re-verify run. (a) The
  `log.jsonl` handoff entry for the resumed run holds that run's own result (the re-verify text),
  not the first run's report: handoff record OK (task 153). (c) A re-verify-only run raised no
  warning: `handoff-issues` printed "no problems recorded". Finding, not fixed: this agent then
  re-sent its earlier full report as a second handoff entry. The agent did this, not a hook defect,
  but the latest record for the agent now holds the re-sent old report plus the re-verify note.
  (b) and (d) were not run here: the Documentation workflow's scribe has no HANDOFF route that
  expects a channel payload, so neither warning can fire. Both were run under
  `### Task 155 run (the two resumed-run payload warnings)` below.

### Task 155 run (the two resumed-run payload warnings)

Tests workflow: `@test` to `@reviewer`, payload `.claude/channels/task-155/reviewer/test.N.md`. One
`@test` agent, dispatched once and resumed twice by `agent_id` via `SendMessage`, with a throwaway
`probe-155.txt` (deleted, never committed). `handoff-issues` ran after each run. Session log:
`.claude/maestro_sessions/<session>/log.jsonl`.

- **Case 1, resumed agent writes its next-numbered payload (`test.2.md`):** observed, no warning.
  Dispatch `16:50:17.978Z kind:dispatch agent:maestro:test`; `Edit(.../probe-155.txt)` 16:50:21;
  `Write(.../.claude/channels/task-155/reviewer/test.2.md)` 16:50:23; handoff `status:success
  label:success` 16:50:26. `handoff-issues`: "no problems recorded". Run 1 (`test.1.md`, 16:49:49)
  was also clean.
- **Case 2, resumed agent edits a file and skips its payload: NOT warned at the time. Superseded by
  `### Task 156 run` below: the warning was raised and then dropped, and is fixed (0.13.23).** Dispatch `16:51:07.632Z`; `Edit(.../probe-155.txt)` 16:51:09; `SubagentHandback`
  16:51:10; handoff `status:success label:success` 16:51:11, output "Deliberately wrote no channel
  payload." No `Write` to `.claude/channels/`. `handoff-issues` at 16:51:35, and again after the
  reviewer step, printed "no problems recorded". Expected: a `missing_payload` warning for
  `.claude/channels/task-155/reviewer/test.N.md`. The unit tests for this check pass; the live run
  did not.
- **Cause (hypothesis at the time; resolved by `### Task 156 run`, where cause 1 was confirmed and 2 ruled out):**
  1. Most plausible: `dropResolvedMissingPayloads` (`resume-delivery.ts`, reached from
     `handoffIssuesCommand` in `maestro-task-status.cjs`) drops a recorded `missing_payload` when
     its file is found through `pendingResumeDeliveries`, keyed on the session `run_id` rather than
     the agent run. Run 1's `test.1.md` carries that run_id, so the missing file looks present.
     Dropping also deletes `handoff_issues`, which erases the trace.
  2. `scanRun`/`startsRun` (`handoff-label.ts`) reset `wroteFiles` on a run-boundary misdetection,
     so the stop hook (`maestro-subagent-log.js`, ~l.272-281) treats the run as re-verify only and
     skips the check.
  3. Unlikely: `payloadWrittenSince` counted an earlier file (`test.2.md`, mtime ~16:50:26).
  The log does not separate these. Decisive probe: rerun case 2 with a debug line recording
  `reverifyOnly` and `checkPayload`'s result, or check whether `session.json` `handoff_issues` is
  populated before `handoff-issues` runs. The channel files were retired at 16:52:54, so their
  mtimes cannot be re-read.
- The task 154 finding (a resumed agent re-sends its old report on a re-verify) did not recur.

### Task 156 run (the dropped missing-payload warning)

The Task 155 case 2 warning was raised by the stop hook and then dropped by `handoff-issues`. Not a
run-boundary misread: that suspect was ruled out for this shape.

- **Cause, confirmed:** `dropResolvedMissingPayloads` (`resume-delivery.ts`, called from
  `handoff-issues` in `maestro-task-status.cjs` and from `maestro-resume-target.cjs`) matched lane
  files by session `run_id` only. The first run's earlier-numbered `test.1.md` carries that run id,
  so it counted as proof that `test.N.md` was present. Confirmed first by a fixture that ran the
  installed hook and CLI scripts, then by the live repeat. The order was the reverse of the ticket's;
  the manager accepted that (m010).
- **Fix (plugin 0.13.23):** a lane file resolves a `missing_payload` only when its mtime is at or
  after the issue's `ts` (1 s slack, as the hook's own check). An unreadable mtime or an unparseable
  `ts` never resolves it. Both callers pass `writtenAt` built from `channelFileMtime`, exported
  through the `maestro-session` bundle.
- **Live repeat** (resumed `@test`, `agent_id` a787bb5d7646cd420, `test.1.md` already in the lane):

  | Resumed run | `handoff-issues` printed |
  | --- | --- |
  | edits a file, writes no payload | `NO PAYLOAD written for HANDOFF: success (agent_id a787bb5d7646cd420)` |
  | edits a file, writes `test.2.md` | `Maestro handoffs: no problems recorded.` |
  | re-verify only | `Maestro handoffs: no problems recorded.` |

  The probe file was deleted afterwards.
- **Fixed (`152`, plugin 0.13.24):** the same warning was listed twice. `maestro-subagent-log.js`
  appended to `handoff_issues` with no dedup when the stop hook fired twice for one resumed run. It
  now appends through `appendHandoffIssue`, which lists an issue once per `kind|agent_id|files`.

## Things that bite

- **Excluded commands run the protected installed copy, and gates trust only a provable `maestro.json`
  (`289`).** A sandbox exclusion names the absolute copy recorded in `installed_plugins.json`. The
  approval guard, the human-review gate and the worker-question gate read their config only through
  `gateProjectConfig` (`gate-project.ts`), never `<cwd>/.claude/maestro.json`:

  | Where the project root is | Config read |
  | --- | --- |
  | a main checkout, or no git checkout | its own `.claude/maestro.json` |
  | a Maestro worktree whose main is confirmed | main's file at the same relative path, never the worktree's own (its worker writes it); main's file must exist, be `version: 3`, and hold `approvals_in_manager`/`manager_approval` only as booleans |
  | anything it cannot prove | `{ refused }`, and the gate **denies** |

  Main is proven only from Maestro's layout (`<repo>-task-<N>` or `<repo>-freeform-<id>` next to
  `<repo>`) plus the `.git` file → `.git/worktrees/<name>` → `commondir` chain back to main's own
  `.git` folder, never from what the worktree says. Refused also: a root under a `.claude` or `.git`
  folder, a checkout built inside a linked worktree or posing in the layout, a link anywhere from the
  checkout down to the file, a hard-linked or special file, and any filesystem error other than
  "missing" (`UncheckablePath`). Names compare case- and Unicode-folded (`foldName`). Only the
  Docker-worker merge stays excluded; the host merge is a `!` line. Details: `installing-maestro`,
  `workers-and-landing`, `guard-design`.

- **An excluded run never depends on the current folder (`344`).** A `!` shell can sit in a folder
  that was deleted, and then `process.cwd()` throws `ENOENT: uv_cwd`. `applyExcludedRun`
  (`protected-plugin.ts`) reads the cwd in a `try` and passes `""` on failure. `hardenExcludedRun`
  then finds the checkout from `CLAUDE_PROJECT_DIR`, else the cwd, else main (the absolute
  `--project`), and never looks up a missing cwd. After pinning, the process `chdir`s into the
  verified checkout, so later git calls have a real folder. Rule for any script the `maestro-update`
  flow runs: an absolute `--project` (or project argument) decides the run, and nothing calls
  `process.cwd()` before that is settled. `report-reconcile-344.test.ts` covers the deleted-folder
  case.

- **Docker worker prints a plain command for `worktree` and `freeform-check` (`324`).** With `MAESTRO_WORKER_RUNTIME=docker`, `excluded worktree` and `excluded freeform-check` print `node .claude/scripts/maestro-task-status.cjs --project <main> <id>` with no `! `, from the main checkout's own copy. The container's sandbox is off, so the worker runs it itself, alone in its call. Every other id keeps the protected `!` line. Code: `protectedCommandWithWhy` (`protected-plugin.ts`).

Each sub-concept carries the traps specific to it. These cut across all of them:

- **Linux bubblewrap blocks a worker's commit on its branch (`218`).** The branch ref cannot be updated. In a live session the common `.git` is writable but the granted ref is its own bind mount, so git cannot rename its lock over it: `couldn't set 'refs/heads/task-NNN'` (`293`). Where `refs/heads/` is read-only, the bind for the missing `refs/heads/task-NNN.lock` is skipped and the commit fails with `Read-only file system`. Workaround: commit detached, then the sandbox-excluded `maestro-advance-branch.cjs` helper, run from the installed plugin, moves the branch (fast-forward only). The exclusion is granted only when no folder the worker can write holds the helper, since a worker that can rename a parent folder could plant a script at the excluded path. `denyWrite` and the `Edit` deny are a second layer. The grant is written on every platform; only the need is Linux-specific, and macOS is unchanged. The grant is not a boundary: Claude Code grants the whole shared `.git` with no entry, so the worker's writes still reach the main checkout (`guard-design`'s probe record). Detail and limits: `task-queue`'s `sub-concepts/task-claims.md`.
- **`maestro.json` is the single source of truth.** Hand-edit it then run `/maestro-update` to
  re-render the orchestrator.
- **`maestro/SKILL.md` has managed regions, and they _do_ get overwritten.** `Maestro:STEPS` and
  `Maestro:PRINCIPLES` are plugin-owned: `/maestro-install` and `/maestro-update` re-sync them from
  `templates/maestro/SKILL.md` on every run, which is how template improvements reach existing
  installs. `Maestro:HANDOFFS` is rendered from `maestro.json` and carried across a sync.
  **Everything outside the markers is yours and never touched** — put customisations there, not
  inside a region. The corollary: content the template adds **outside** a managed region reaches new
  installs only. The region list is `MANAGED_REGIONS` in `scripts/lib/maestro-skill-regions.cjs`;
  widening a region shrinks the space users can customise, so add regions rather than swallowing the
  whole file.
- **Pre-regions installs get migrated, not synced.** A `SKILL.md` with no `Maestro:STEPS` marker
  can't be synced in place (there's nothing to anchor to), so the installer backs it up to
  `SKILL.md.bak` and writes the template, reporting `orchestratorSkill.action === "migrated"`. Both
  install skills are told to surface that and offer to re-apply prose from the `.bak`. This happens
  once per project.
- **A task's own `Skills to use` name can name a skill outside the repository root's
  `.claude/skills`, and the Skill tool won't find it (`061`).** The orchestrator template's Step 3
  falls back to `node .claude/scripts/maestro-resolve-skill-path.cjs "<name>"`
  when the Skill tool answers "Unknown skill" — it prints the `SKILL.md` path when the id is a
  project skill living elsewhere in the tree, or nothing when it isn't a project skill at all (a
  typo, a plugin skill), and the orchestrator is told to `Read` a printed path directly rather than
  treat empty output as an error. Same resolver `maestro-inject-agent-context.js` uses for
  `loaded_skills`/`referenced_skills` — see `installing-maestro`'s manifest sub-concept for the
  shared `skill-resolve.ts` walk behind both.
- **A hook's `additionalContext` over 10,000 characters is not delivered whole (`300`).** Claude Code
  keeps the output in a file and sends the agent a 2,000-character preview plus the path, which the
  sandbox cannot read. The budget keeps every start under 8,500 characters (`hooks.md`, "Starting-context
  budget"). Do not raise `MAESTRO_CONTEXT_BUDGET` above that; it can only lower it.
