# Task 275 — manager review brief (round 1)

## Goal

A new PreToolUse hook, `maestro-handback-gate`, matched on `SubagentHandback|SendMessage`, refuses a workflow subagent's hand-back at the call in three cases: its label fits no edge (e.g. `HANDOFF: done`), it has no HANDOFF line, or it is a FAIL verdict ending `HANDOFF: success`. Each hand-back is refused at most once per run, and the deny reason names the label written and every label the step accepts.

## Deviations

- One more scribe label is never refused: `test change needed that scribe cannot make`, which `agents/scribe.md` also documents as deliberately unrouted. As with plain `partial`, it is exempt only for the scribe and only where no edge fits it.
- A SendMessage with a malformed HANDOFF line (e.g. `HANDOFF success`) counts as a hand-back, following the stop hook's existing rule, and is refused as label-less.
- The gate also skips a main session started with `--agent`, which has an agent_type but no agent_id. This is one of the ticket's fail-open cases.

## Decisions

- The once-per-run mark is stored in `session.json` as `handback_refusals[agent_id]`, with `run_since` equal to the stop hook's `runStartedAt`. SubagentStart clears it, so a resume clears it. The mark is written before the deny: if the write fails, the call goes through.
- A refused call is recognised in two ways: by the tool_result marker `[maestro-handback-gate]`, and by the `tool_use_id` saved in the mark. `scanRun`, the stop hook's wait, `runProfile` and `handoff-issues` all skip a refused call.
- `success` is listed only when a success edge exists, and `blocked` is always listed.
- Manager direction from 239 is covered by tests: the ` (<builder>)` suffixed PARTIAL labels route exactly, and a bare `partial` with one PARTIAL edge is a near miss, so it is never refused. A bare `partial` against two builder edges fits both, so it is refused with both labels listed.
- The plugin copy of the hook stands down when the project registers the hook itself (installed mode).

## Touches

- New: `apps/maestro/src/core/handback-gate.ts`, `plugins/maestro/scripts/maestro-handback-gate.js`, `apps/maestro/test/core/handback-gate-275.test.ts`
- Changed: `handoff-label.ts`, `types.ts`, `plugin-entries/maestro-session.ts`, `hook-registrations.ts`, `install.ts` (HOOK_SCRIPTS, which feeds the runtime assets), `maestro-install.js`, `maestro-subagent-log.js`, `maestro-task-status.cjs`, `hooks/hooks.json`, the generated `lib/maestro-session.cjs`, and `plugin.json` 0.16.61 → 0.16.62
- Still to come: the maestro-architecture docs (scribe step), `pnpm refresh:runtime` (user), and the live check (user)

## Sibling impact

- 239: merge order is unchanged (239 first, this branch rebases). The rebase overlaps on `handoff-label.ts`/`handoff-check.ts` and the regenerated `maestro-session.cjs`, which is rebuilt, never hand-merged.
- Other open plugin tasks (213, 238, 273, 274): the version, the libs and the mirrors overlap. Whichever merges second rebuilds.

## Questions

- Is the extra scribe exemption (`test change needed that scribe cannot make`) acceptable, or should the gate judge it like any other label?
- None of the three live checks (plugin, installed, Docker) has been run yet. The user will run plugin and installed mode with their login. Is marking Docker as unverified acceptable?
