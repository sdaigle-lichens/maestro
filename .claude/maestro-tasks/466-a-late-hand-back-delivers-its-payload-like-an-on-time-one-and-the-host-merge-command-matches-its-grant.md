# A late hand-back delivers its payload like an on-time one, and the host merge command matches its grant

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Core source code including printed messages, plugin hook and command scripts, tests, rebuilt plugin libs and script mirrors, a patch version bump of the plugin, and project docs. Follow-up of task 457's post-mortem; the plan was reviewed by reading code only, so reproduce each symptom with a failing test first.

(1) Late hand-back payloads. When an agent hands back after its stop was already recorded, its payload is stamped only by the resume check (`stampLateHandback`, called from maestro-resume-target.cjs). `next` and the prompt hook therefore leave out the `deliver:` part.
- One shared operation settles a late report, in this order: judge the payload, stamp it, record the settlement in the log, then compute the next action. Never stamp first: a stamp refreshes the file's time and can make a stale file pass as this run's payload.
- It covers every late agent being settled, not only the latest hand-off.
- `next`, `plan-step`, `handoff-issues`, the prompt hook (maestro-next-action.js) and the resume check all use it. Today the prompt hook writes no settlement line, so a later reader cannot tell the report was late.
- It stamps and logs once, whichever of the stop hook and the prompt hook runs first.
- A newly started receiver then gets the payload inline, as on time. Today it is listed as unstamped, with only its path.
- The resume check judges the late report first, so a missing payload gives the same issue as on time.

(2) The path in a host worker's merge turn. The printed `advance-branch --worktree` command has the recorded worktree path raw, while the grant in `sandbox.excludedCommands` has the real path, quoted. They differ for a symlinked path or one with special characters.
- Keep the printed command. Print the real path, resolved by the callers in maestro-epic.cjs, quoted by the same function as the grant.
- Keep one `shellWord`, the wider one of protected-plugin.ts, so grants in user settings keep their text. A worktree grant whose text changes is replaced by the next prepare command.
- For a real path of plain characters the printed text stays byte-identical. Task 457 kept the host turn unchanged; this is the one deliberate exception.

Out of scope: the desktop app's log view, `next` after a missing payload was cleared, and a `HANDOFF: success` with no verdict.

## Acceptance criteria

- [ ] One table-driven test runs the same report late and on time through `next`, `plan-step`, `handoff-issues`, the prompt hook, the resume check and a new receiver's injected context, and expects the same action, delivered payload and issue. It fails on the code before the change
- [ ] Two agents that hand back late in parallel both get their payloads delivered
- [ ] An unstamped file from before the run is reported missing after a late report and never delivered; a file stamped by another run is never delivered
- [ ] Both orders of the stop hook and the prompt hook give the same log, channel files and action line, with one settlement line
- [ ] For paths with a space, a quote and each of `@`, `+`, `=`, `:` and `,`, and for a symlinked worktree path, the printed host command equals the grant, and a real shell passes the path unchanged
- [ ] For a plain real path the host worker's merge turn text is byte-identical to the text before the change, and existing user-settings grants keep their text
- [ ] Plugin libs and script mirrors are rebuilt, the parity test passes, and the plugin version has a patch bump
- [ ] The hand-off contract and next-action docs, and the landing skill docs where they describe the printed command, agree with the code
- [ ] The full verification passes at the landing

## Touched surfaces

- apps/maestro/src/core/: resume-delivery.ts, interim-stop.ts, late-handback.ts, next-action.ts, merge-turn-gate.ts, protected-plugin.ts, plugin-entries
- plugins/maestro/scripts/: maestro-task-status.cjs, maestro-epic.cjs, maestro-next-action.js, maestro-resume-target.cjs, maestro-subagent-log.js
- generated: plugins/maestro/scripts/lib/*.cjs, .claude/scripts mirrors; plugins/maestro/.claude-plugin/plugin.json (version, patch)
- apps/maestro/test/core/: docker-deps-457 (pins the unquoted path today), advance-branch-218, merge-turn-297, late-handback-457, late-resume-457 and the late-readers 457 tests
- .claude/skills/maestro-architecture/sub-concepts/handoff-contract.md and next-action.md; .claude/skills/workers-and-landing where it describes the merge turn command
- parallel OK with 437, 462 and 464 (shared: plugin version, generated files, maestro-task-status.cjs or maestro-epic.cjs) and with the guard check task of this batch (shared: next-action.md): whoever merges second rebases, rebuilds the libs, sets the next version and keeps both doc changes

## Blocked by

None — can start immediately
