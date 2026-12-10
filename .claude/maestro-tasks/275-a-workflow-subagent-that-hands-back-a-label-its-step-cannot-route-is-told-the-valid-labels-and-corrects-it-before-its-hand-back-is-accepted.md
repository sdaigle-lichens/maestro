# A workflow subagent that hands back a label its step cannot route is told the valid labels and corrects it before its hand-back is accepted

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today a workflow subagent that ends with a HANDOFF label its step has no route for (for example HANDOFF: done), with no HANDOFF line in its hand-back, or with a FAIL verdict ending HANDOFF: success, is only judged after it has stopped: the subagent stop hook records the issue for the orchestrator, which must then sort it out. Make the runtime refuse such a hand-back at the moment it is made, so the subagent corrects its last line and hands back again.

The hook point is decided (from the Claude Code hooks documentation, https://code.claude.com/docs/en/hooks, read 2026-12-08; partly from a summary of the page, assumed, unverified by a live run): a subagent delivers its report through the SubagentHandback tool, a PreToolUse hook matched on that tool sees the report in tool_input.message together with the calling subagent's agent_id and agent_type, and a deny makes Claude Code tell the subagent its report was not delivered and to call the tool again (up to three times), with the deny reason shown to the model. A SubagentStop block is not used: by then the report has already gone through the tool. A SendMessage carrying a HANDOFF line (the kept legacy hand-back path) is judged the same way.

Rules:
- The deny reason names the label written and the full list of labels that step accepts: success when a success edge exists, every condition-edge label available to that agent in the active workflow, and blocked. It must stand on its own: a resumed subagent never saw the routing block.
- Refused at most once per run: a second wrong hand-back in the same run is let through and flagged exactly as today. The 'already refused this run' mark lives in session.json keyed by agent_id and the run's start (the same run boundary the handoff checks already use), and a resume clears it.
- Never refused: a call with no subagent agent_type (the main session, the orchestrator's own SendMessage, a worker's message to its manager), an agent mapped to no workflow instance, a SendMessage with no HANDOFF line (a progress note or interim stop), a label that fits exactly one edge (a near miss, already routed today), blocked, a label a documented rule deliberately leaves unrouted (the scribe's plain `HANDOFF: partial` in a workflow with no scribe-to-builder edge; where task 239's `PARTIAL: a code change or published plugin doc the scribe may not make` edge exists, that label is routed and judged like any other), a team-meeting participant, an owner run, and any case the check cannot judge (no active workflow, a lib that fails to load): those fail open.
- A refused hand-back call (its tool_result is the hook's denial) is never taken as the run's hand-back by the subagent stop hook, the post-mortem digest or the handoff-issues re-read, and does not end the stop hook's wait for the hand-back to be flushed.

Live check: watch the refusal happen once in a real Claude Code session. It needs a logged-in Claude Code; if the worker cannot run it itself (a throwaway HOME has no login), it hands the user one exact command or steps, naming any keys or files it may write. If the live run contradicts the documentation (the deny is not shown to the subagent, or it does not retry), stop and report to the manager instead of building a substitute.

Kinds of change: code (the shared handoff-check logic in the app core, a new hook entry or script in the plugin), hook registration in the plugin's hooks file and in the installed-mode hook registrations, regenerated plugin libs and .claude/scripts mirrors (a new script is added to the runtime assets list so the parity test covers it), tests, the maestro-architecture hooks and handoff-contract documentation, and a plugin patch version bump. Missing payloads are out of scope.

## Acceptance criteria

- [ ] A workflow subagent whose hand-back ends HANDOFF: done (no matching edge) is refused once, with a reason that names the written label and lists every label its step accepts; its corrected hand-back is accepted and routed.
- [ ] A second wrong hand-back in the same run is not refused and is flagged exactly as today; the once-per-run mark is in session.json and a resume clears it.
- [ ] A refused hand-back call is never read as the run's hand-back: a test with a denied call and no corrected call yet keeps the stop hook polling and ends missing, never unrouted done.
- [ ] Never refused, each covered by a test: main-session calls (no agent_type), agents mapped to no workflow instance, SendMessage with no HANDOFF line, near misses, blocked, the scribe's plain partial where no scribe-to-builder edge exists, meetings, owner runs, and unjudgeable cases (fail open).
- [ ] Tests show the hook registered in the plugin's hooks file and in the installed-mode hook registrations, and the script in the runtime assets list.
- [ ] The refusal is observed live once in a real session (plugin mode, installed mode and a Docker worker each observed or marked unverified with the reason); the done report says who ran the check and its raw result.
- [ ] Plugin patch version bumped; the user runs pnpm refresh:runtime; the parity test is green; the maestro-architecture hooks and handoff-contract documentation describe the gate and cite the hooks documentation.

## Touched surfaces

- apps/maestro/src/core/handoff-check.ts (and handoff-label.ts for skipping refused calls)
- a new plugin-entries source or plugins/maestro/scripts hook script, and its .claude/scripts mirror
- plugins/maestro/scripts/maestro-subagent-log.js and mirror
- plugins/maestro/hooks/hooks.json; apps/maestro/src/core/hook-registrations.ts; runtimeAssets
- generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- .claude/skills/maestro-architecture/sub-concepts/hooks.md and handoff-contract.md
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 239 (edge set and routing text): merge order 239 then this, this rebases; version, libs and mirrors overlap all open plugin tasks (213, 238, 273, 274 ...): whoever merges second rebases and rebuilds

## Blocked by

None — can start immediately
