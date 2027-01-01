# The writers — how the log gets written

All live in `plugins/maestro/scripts/` and append through `appendSessionLog`
(`scripts/lib/maestro-session.cjs`, generated).

| Trigger | Script | Entry |
| --- | --- | --- |
| PreToolUse | `maestro-session-log.js` | tool call: `ts, origin, log` |
| SubagentStart | `maestro-subagent-log.js` | `dispatch` |
| SubagentStart | `maestro-inject-agent-context.js` | `channel_delivery` (`036`/`037`) |
| SubagentStop | `maestro-subagent-log.js` | `channel_delivery` `via:"resume"`: resumed run only, BEFORE its handoff (`088`) |
| SubagentStop | `maestro-subagent-log.js` | `channel_delivery` `via:"ack"`: scribe only, one per gap file named on `SKILL_GAPS_HANDLED:` (`112`) |
| SubagentStop | `maestro-subagent-log.js` | `handoff`, or `transition` when there is no `agent_type` |
| `handoff-issues`, `next` or `plan-step` command (not a hook) | `maestro-task-status.cjs` | `interim_settled` (`169`) |
| SessionEnd | `maestro-session-cleanup.sh` | none: cleans up |

- The file is resolved by `resolveSessionId` from the payload's `session_id`. A subagent's payload carries
  the MAIN session's id, so a whole run lands in one file, which is what makes `agent_id` correlation
  possible.
- The hooks no-op when `.claude/maestro.json` is absent, and **silently** when no session id resolves.
- `fs.appendFileSync` only, so parallel subagents can write concurrently.
- **Which copy runs:** `hooks.json` registers the plugin's copy (`${CLAUDE_PLUGIN_ROOT}/scripts/`). It
  stands down through `projectOwnsHook` when the project registered its own `.claude/scripts/*.cjs` copy,
  so only one writes. An edit to the plugin script therefore does not reach such a project until a
  re-install (see `updating-maestro`).

## Tool-call entries

`origin = p.agent_type || "main_session"`. `log` is a compact summary: `Read(/path)`, `Bash(cmd[:60])`,
`Skill(name)`, or the bare tool name when unknown.

## `maestro-subagent-log.js`

**SubagentStart → `dispatch`.** `input` is the payload's `last_assistant_message`: the main session's
message that spawned the agent. `offered_skills` is present only when the hook surfaced some. A
team-meeting participant (`083`) or an owner run (`081`) also gets `meeting: true` / `owner_run: true`,
which keeps the run out of `agentRunsFromLog` (never a resume target).

**SubagentStop with an `agent_type` → `handoff`.** `output` is the agent's entire final message. `loaded_skills` (`425`) is set from the run's transcript, see `log-entry-schema.md`.
`parseHandoff` takes the last `HANDOFF:` match (tolerates surrounding backticks/asterisks): `success`
(case-insensitive) → `status:"success"`, another label → `"condition"`, no match → `"unknown"`. A label that
routes as success because it names the success edge's receiver is logged `status:"success"` with the label as
written (`457`, v3 configs). The same stop also:

- **Recovers a missing HANDOFF** (`078`/`087`) from the agent's own transcript (`agent_transcript_path`)
  when it was handed back through `SubagentHandback` / `SendMessage`. Skipped for meeting and owner runs.
- **Judges the handoff** (`108`): a defective label, route or payload becomes `handoff_issue` on the entry,
  is appended to session.json's `handoff_issues`, and is surfaced as a systemMessage. Meeting and owner
  runs log `meeting turn` / `owner run` and skip judging.
- **Defers an interim stop** (`160`): when the readable transcript shows no real hand-back in the run, the
  entry gets `interim: true` (never `false`; absent otherwise), `log: "interim stop (no hand-back yet)"`
  and no `handoff_issue`. The stop goes into session.json's `pending_interim`, and `handoff-issues` flags
  it `missing` later if nothing resumed the agent. The entry is never rewritten, so **`interim: true`
  without `handoff_issue` does not mean "judged fine"**. From `169` it also carries
  `settles_in_log: true`: a later `interim_settled` line settles it, and no such line yet means "not
  settled yet", never "missing".
  - A real hand-back is a `SubagentHandback` call, or a `SendMessage` with an uppercase `HANDOFF: <label>`
    at a line start. A malformed whole line (`HANDOFF success`) also counts, and is flagged at once.
  - The payload check of a judged stop measures from the agent's first dispatch.
- **Stamps channel files** (`036`): the agent's lane files get a run stamp (`ensureSessionRunId` +
  `writeStamp`), minus meeting/owner-run leftovers. Not at an interim stop: the run is not over.

**SubagentStop with NO `agent_type` → `transition`** (`origin:"transition"`, message kept as `output`):
not a workflow boundary, so it must not look like a failed agent.

## `channel_delivery` entries

**Written by the injector, not the logger**: the hook that inlines a channel payload as
`additionalContext` logs it at the same moment. `origin` is hardcoded `"main_session"`, so the entry is
not in the receiving agent's segment (see `instance-correlation.md`).

- **Resumed run (`088`)**: Claude Code drops a resume's `additionalContext`, so the injector neither
  inlines nor logs. The run's own SubagentStop retires the files it was handed by path and logs them with
  `via:"resume"`.
- **Scribe gap reports (`112`)**: inlined to every scribe start and logged as an ordinary delivery each
  time (log line ends `(gap, kept)`) without being retired. The scribe's SubagentStop retires those named
  on its `SKILL_GAPS_HANDLED:` line and logs `via:"ack"`.

## `interim_settled` entries (`169`)

After a subagent returns, the orchestrator runs `maestro-task-status.cjs handoff-issues` or `next`; both
settle pending interim stops. `plan-step` (except to `pending`) settles only those whose hand-back has landed
(`457`). Each settlement appends one line, after the `session.json` write that drops the marker:

```json
{ "ts": "…", "origin": "main_session", "kind": "interim_settled", "agent": "backend", "agent_id": "…",
  "stop_ts": "…", "settled_as": "missing", "label": null, "log": "interim stop settled: backend missing HANDOFF" }
```

`settled_as` is `missing` (no hand-back) or `late_handback` (it landed after the stop; `label` holds its
HANDOFF label, `verdict` its verdict or null, and `handoff_issue` appears only when the judge reported an
issue). The line keeps no report text, so `next` routes from `label` and `verdict`. For its row, see
`panes.md`; for its effect on the run's card, `instance-correlation.md`.

## SessionEnd cleanup

`maestro-session-cleanup.sh` (or its project-local `.cjs` twin) runs in order: `recordSessionRun` (`080` metrics, into `.claude/maestro-metrics/`), `endSessionState(claudeDir, sid, reason)`, then `sweep(cwd)` over `.claude/channels` (`036`).

`endSessionState` (`core/session-end.ts`, `443`) deletes nothing. It appends one `session_end` line to the session's log. A final end (any reason outside `prompt_input_exit`, `other`, `resume`) also writes `ended.json`, stamps the heartbeat dead, releases the session's claims and drops its `run_id`. The folder stays for the 7-day sweep (`deleting-sessions.md`). A session that dies hard never runs this; its folder is swept by the same rule.
