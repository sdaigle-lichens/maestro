# Resuming an agent, the thinner injection, and resume delivery (`039`, `040`, `088`)

## A condition-edge loop-back can resume instead of spawn (`039`)

Routing back on a condition edge, the orchestrator first runs `node .claude/scripts/maestro-resume-target.cjs "<agent type>"`. It reads the `kind:"handoff"` entries of **its own session's** `log.jsonl` and prints the `agent_id` of that bare agent type's most recent completed run, or nothing when there is none or the active workflow maps that type to more than one instance (ambiguous).

- A printed id is resumed via `SendMessage` addressed to that `agent_id` (never by name), so the agent keeps its memory of what it built. Empty output, or a refused `SendMessage` (a user-stopped agent, a same-agent-name check), falls back to a cold `Task` with no visible error.
- An `agent_id` that ever had a team-meeting turn is never a resume target (`team-meeting.md`).
- The **forward** path is always a fresh `Task`: a clean context is the point there, and resuming only on backward edges bounds context growth.

## A resume never receives `additionalContext` (`088`)

**Trap: what the hook *emits* is not what a resumed agent *sees*.** Claude Code runs `SubagentStart` for a `SendMessage` resume but drops its `additionalContext` (the transcript has a `hook_success` attachment and no `hook_additional_context`). So the reminder line, the REQUIRED-payload block and any inlined payload never reach a resumed agent.

A resume's payload therefore travels **by path, in the orchestrator's own `SendMessage`** (`src/core/resume-delivery.ts`, in the `maestro-session` bundle):

| Step | Who | What |
| --- | --- | --- |
| 1 | `maestro-resume-target.cjs` | After the `agent_id`, prints `deliver: .claude/channels/<scope>/<receiver>/<file>` per current-run file in the target's lane **in this session's own scope** (`144`) and records them in `session.json` `resume_deliveries[<agent_id>]` (`{file, sender, run_id}[]`). |
| 2 | Orchestrator | Names every `deliver:` path in the `SendMessage` and tells the agent to Read it. It never reads the payload itself. |
| 3 | `SubagentStart` (resume) | Leaves the lane alone: no inline, no retire, just a path mention. |
| 4 | Resumed run's own `SubagentStop` | `retireResumeDeliveries` retires exactly the recorded files (matched by full scoped path, so a record from another scope retires nothing), logs each as `channel_delivery` with `via:"resume"` **before** the run's handoff entry, and drops the record. A scribe-lane gap report (`112`) is skipped (`channels.md`). |

The same CLI checks the loop-back's **expected** payload, resume or cold: if the latest workflow handoff's route to this target resolves a protocol (`expectedLoopbackPayloads`, via `payloadRoutes`) and no current-run file from that sender is in the lane, it prints `missing: <file> (from <sender>)` and appends a `missing_payload` issue to `handoff_issues` (deduped by kind, agent_id, files). The orchestrator then has the sender write the file and reruns the CLI. A first output line starting `missing:` means no `agent_id`.

**Moved parts survive a resume (`300`).** The parts the starting-context budget moved, `.claude/channels/<scope>/.context/<agent_id>/`, are kept for the workflow run, so a resumed agent's pointer to a moved shape or report still resolves.

## What the hook emits for a resume (`040`)

`maestro-inject-agent-context.js` asks `hasCompletedRun(lines, agentId)` (`agent-runs.ts`, beside `resumeTarget`). It reads `kind:"handoff"` entries, never `kind:"dispatch"`, so it does not depend on the order of the sibling `maestro-subagent-log.js` write for the same run. A missing or unreadable log degrades to "not a resume" (full injection).

- One line replaces the skills, the `HANDOFF:` routing, the per-route protocols and the report: "Resumed run — the skills, handoff routes and output format from your first run still apply."
- An agent on no workflow (`172`, `resumeLine`) gets only what its first run had ("skills", "output format", or both), never handoff routes, and no line when it had neither.
- **The REQUIRED-payload instruction (`087`) is still emitted**: `payloadRequirement(..., { withShapes: false })`, the channel file per route without shapes, because it governs the hand-back the resumed run is about to make.
