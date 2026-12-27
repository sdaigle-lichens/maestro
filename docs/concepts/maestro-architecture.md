---
type: concept-overview
concept: maestro-architecture
commit: 4c1ce96a70d32d15eb2d283264e46d3dbec95592
updated: 2026-12-25
---

# How Maestro runs a request

> For humans. A simplified picture: if this page and the code disagree, the code is right.

## The idea

You draw a workflow in the Maestro app: which agents work, in what order, and where to go when something fails. When
you type `/maestro <request>`, your Claude session becomes the **orchestrator**: it picks a workflow and starts one
agent at a time. Small scripts called **hooks** run around each agent. They give it its instructions, check its report
and work out the next step, so the orchestrator doesn't have to remember the workflow.

## The picture

```mermaid
flowchart TD
  app["1 · Maestro app<br/>you draw the workflow"] -->|saves| config["2 · maestro.json<br/>agents, order, routes"]
  you(["You type /maestro"]) --> orch["3 · Orchestrator<br/>picks a workflow, starts agents"]
  config --> orch
  orch -->|starts or resumes| brief["4 · Briefing hook<br/>adds skills, routes, waiting notes"]
  config --> brief
  brief --> agent["5 · Agent<br/>does one step"]
  agent -->|"report ending in HANDOFF:"| next["6 · Next-action hook<br/>checks the report, updates the plan"]
  next -->|"one line: NEXT, STOP, ASK..."| orch
  agent -.->|writes notes for another agent| notes[("7 · Channel files")]
  notes -.-> brief
  next <--> plan[("8 · Session state<br/>plan and log")]
```

The loop 3 → 4 → 5 → 6 → 3 is the heart of Maestro. It turns once per agent step.

## An example

The request is invented. The workflow is this project's real `Backend` workflow:

`@backend → manager review → @test → @reviewer → @scribe`

You type: `/maestro saving a workflow loses its edge labels`

1. **Choose.** The orchestrator picks `Backend` and records it. A script writes the five steps above as the plan, all
   "pending".
2. **Brief.** The orchestrator starts `@backend`. Before the agent begins, the briefing hook adds the skills it can use,
   the `HANDOFF:` labels it may end with, and the exact files to write its notes to.
3. **Work.** `@backend` fixes the bug and writes notes for the tester in
   `.claude/channels/session-1a2b3c4d/test/backend.1.md`. Its report ends with `HANDOFF: success`.
4. **Decide.** The next-action hook marks `@backend` done and prints `STOP: manager review`. The orchestrator must pause.
   This request belongs to no epic, so there is no manager and the review comes to you. You approve.
5. **A failure.** `@test` starts and receives the notes from step 3. It finds that empty labels still disappear, writes
   the details for `@backend`, and ends with `HANDOFF: FAIL: backend code (a test exposes a defect)`.
6. **Go back.** That label matches an arrow in the workflow, from `@test` to `@backend`. The hook sets `@backend` and the
   steps after it back to pending, but keeps the manager review done. The orchestrator **resumes** the same `@backend`
   agent, which still remembers its work, and points it to the tester's notes.
7. **Finish.** `@backend` fixes the defect, `@test` passes, `@reviewer` approves and `@scribe` updates the docs. The plan
   has no steps left, so the orchestrator moves on to landing the work.

What if `@test` had ended with `HANDOFF: something is wrong`? No arrow has that label. The hook would print `ASK:` and
you would decide. Maestro doesn't guess a route.

_Left out: this project also runs a script after the manager review that can add a "cold review" step for sensitive
changes._

## Words to know

| Word | Meaning | Example |
| --- | --- | --- |
| Workflow | The steps, plus the arrows between them | `Backend` |
| Success path | The steps when nothing goes wrong | `@backend → ... → @scribe` |
| Condition edge | A labelled arrow to follow in a specific case | `FAIL: a test` |
| Handoff | The last line of a report, which picks the arrow | `HANDOFF: success` |
| Payload | Notes one agent leaves for another | what failed, how to reproduce it |
| Channel | The folder where those notes wait | `.claude/channels/<scope>/<receiver>/` |
| Loop-back | Returning to an earlier step | `@test` back to `@backend` |

## Easy to get wrong

- **The orchestrator doesn't pass the notes along.** They go through files, which keeps its context small. It sees only
  the report.
- **`maestro.json` is the source of truth.** The workflow list in the orchestrator's `SKILL.md` is generated from it, so
  edits made there are overwritten.
- **An agent only gets its waiting notes automatically when it starts fresh.** Claude Code drops what a hook adds to a
  resumed agent, so the orchestrator names the files in its message instead.
- **An agent stopping isn't always an agent finishing.** It may be waiting on background work. A stop without a report is
  noted first and judged later.

## Where each box lives

| Box | Start reading at |
| --- | --- |
| 1 · Maestro app | `apps/maestro/src/core/save.ts`, `apps/maestro/src/core/render.ts` |
| 2 · maestro.json | `apps/maestro/src/core/config.ts` |
| 3 · Orchestrator | `plugins/maestro/templates/maestro/SKILL.md` |
| 4 · Briefing hook | `plugins/maestro/scripts/maestro-inject-agent-context.js`, `apps/maestro/src/core/handoff-payload.ts` |
| 5 · Agent | `.claude/agents/` |
| 6 · Next-action hook | `plugins/maestro/scripts/maestro-next-action.js`, `apps/maestro/src/core/next-action.ts`, `apps/maestro/src/core/handback-judge.ts` |
| 7 · Channel files | `apps/maestro/src/core/handoff-channels.ts`; finished tasks' folders: `apps/maestro/src/core/finished-scopes.ts` |
| 8 · Session state | `apps/maestro/src/core/session-runtime.ts`, `apps/maestro/src/core/plan.ts` |

All hook registrations are in `plugins/maestro/hooks/hooks.json`.

## Observations (2026-12-25)

These are opinions and questions to discuss, not part of the explanation above.

- **Many hooks.** `hooks.json` has 27 registrations, 13 of them before tool calls. The loop above needs only a few. Could
  the guards be grouped, or described as a separate concept?
- **Two ways to deliver notes.** Fresh and resumed agents get them differently because of a Claude Code limit. If that
  limit goes away, one path could be removed.
- **A very large skill.** The `maestro-architecture` `SKILL.md` is about 88 KB and includes results of past test runs.
  Could that history move out?
