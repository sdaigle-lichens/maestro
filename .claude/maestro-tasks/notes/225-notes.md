# Task 225 notes

## Part 1: what "ran out of room" was in 214

**Cannot be told** (context, turn limit or output length).

- The only trace is report r061 of the epic containerized-workers (2026-12-03): "the @test agent ran out of room several times".
- The 214 task file has no Post-Mortem section. Reports r057 to r060 and r062, and EPIC.md, say nothing about the kind of limit.
- 214's session log is gone.

## Part 4: guard sentence

The ticket's premise is wrong: the template **still said** "such as a script file the session wrote, gets past it". The maestro-architecture skill (hooks, `228`) says a script run through an interpreter is read and judged, so the two differed.

Changed to: "a command the guard cannot read, such as one built from pieces or a script run directly rather than through an interpreter, gets past it". Both examples are in the accepted limits of the guard-design skill.

## Part 5: where the rule went

`apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md`, new section "Before saying a subcommand or option does not exist", plus the same trigger in the skill's description.

Why there: the backend instance in `.claude/maestro.json` loads no skill up front and lists this one as referenced, and the skill is the one about generated libs versus hand-written scripts. An agent chooses a referenced skill by its description, so the trigger had to be there too.

## Part 6: the two `missing_payload` flags in 233

**The cause cannot be told.** Reports r096 to r099, 233's Post-Mortem and EPIC.md do not record the flags, which agent they were for, or whether a write was tried and denied. The worker log is gone. The Post-Mortem only shows that the reviewer payload was written after the documentation step had been dispatched.

**Shape missing at the end, or only on a resume?**

- On a first run the shape is injected with the "REQUIRED before your HANDOFF line" block.
- On a resume Claude Code drops the injected context (task 088, the agent-resume doc), so the agent has only its own earlier transcript and the orchestrator's message.
- The one quote we have (227's backend: "I did not have the exact injected ... shapes in front of me") is from the resumed pass. Whether the shape was already out of view when the agent first ended cannot be told: 227's log is gone.

**Is the write refusal systematic for Docker workers?** Not shown. Payloads were missing in many Docker runs (226, 227, 230, 237, 241, 257, 258, 260, 264, 266), but the reports say the agent returned none, not that a write was denied. A refusal is recorded for 219 only (found by 223) and in code-graph tasks 096 and 097. Task 256 later made the channels folder a writable mount. So the template does not say it is systematic.

**Template gap found and fixed, in the existing fallback bullet.** It told the orchestrator to write the file from the payload in the agent's final message, and did not say what to do when that message holds none. Reports r110 and r151 show the orchestrator then wrote the files itself from the messages. The `handoff-issues` worktree note already had the rule (ask for the payload JSON, never reconstruct one). The bullet now says the same, and that a resume does not bring the shape back. No payload-timing rule was added.

**Likely cause (added from the manager, host-workers note n001).** Claude Code cuts a hook output over about 10,000 characters down to a 2,000-character preview plus a file path. Maestro's SubagentStart context goes over that limit:

- for the backend agent, in every case;
- for the test and scribe agents, whenever there is a hand-off.

The figures are in `.claude/epics/host-workers/EPIC.md`, bullet "Cut starting context, findings". In the live check on 291, the test agent never saw its HANDOFF labels. So the payload shapes were most likely never in view past the preview, not lost late in a long run.

This run's evidence fits: on its first pass, task 225's test agent said it "could not read the injected route context ... the persisted output file path was missing" and wrote no payload.

The fix is host-workers task 300. No code was changed for it here, and no payload-timing rule was added.

## Part 8: does the guard allow a worker's read and report commands?

**All allowed. Nothing to follow up.**

How: the real hook, run as a child process with JSON on stdin (`{tool_name:"Bash", tool_input:{command}, cwd, session_id}`), a throwaway HOME and project under `$TMPDIR`. The project had an epic `demo` with manager `demo-manager`, and a recorded worker `demo-001` whose name is stored in its `session.json`. `<cache>` is `<HOME>/.claude/plugins/cache/maestro/maestro/0.16.61/scripts`, registered in that HOME's `installed_plugins.json`.

| Command | Result |
| --- | --- |
| `node .claude/scripts/maestro-epic.cjs of "001-a.md"` | exit 0, empty output: allowed |
| `node .claude/scripts/maestro-epic.cjs approval-check --task "001-a.md" --stop "commit" --commit <sha>` | exit 0, empty output: allowed |
| `node .claude/scripts/maestro-epic.cjs approval-check --task "001-a.md" --stop "commit" --commit $(git rev-parse HEAD)` | exit 0, empty output: allowed |
| `node .claude/scripts/maestro-epic.cjs report --task "001-a.md" --file "report.md"` | exit 0, empty output: allowed |
| the same four with `node <cache>/maestro-epic.cjs` | exit 0, empty output: allowed |
| `node "$CLAUDE_PROJECT_DIR"/.claude/scripts/maestro-epic.cjs of "001-a.md"` | exit 0, empty output: allowed |

Each was run through both hook copies (plugin `.js`, project `.cjs`), as a host worker and with `MAESTRO_WORKER_RUNTIME=docker`: 36 runs, same result.

Control, so that "empty output" means something: `approval-guard-260-hook.test.ts` runs the same hook and passes (4 tests), including a refused manager-only command.

Not covered: a real Claude Code session, the sandbox or the permission classifier. This is the hook's own decision only.

## Part 9: what `of` really returns

Same throwaway project:

| Case | Exit | Output |
| --- | --- | --- |
| task in an epic | 0 | the slug |
| task in no epic | 0 | nothing |
| no argument, or an empty one | 1 | stderr `maestro-epic: missing argument. Usage: of <NNN-task.md>` |
| script or its `lib` folder missing | 1 | stderr, node's "Cannot find module" |
| unknown task | 0 | nothing |
| `status.json` corrupt or missing | 0 | nothing |
| wrong project folder | 0 | nothing |

The last three look the same as "no epic", so the template's rule cannot catch them. See follow-up 1.

## Follow-ups for the manager

1. **Code:** `of` prints nothing with exit 0 when the tracker cannot be read. `readStatusMap` in `apps/maestro/src/core/tasks.ts` returns an empty map on any read or parse error. `of` should exit non-zero for an unreadable tracker, and perhaps for a task it does not know.
2. **Code:** a resumed agent does not get the payload shape back. `handoff-issues` could print the shape, or its file path, for the orchestrator to send.
3. **Manager skill:** it covers a `blocked` verdict that arrives as a question (`qNNN`). A host worker, or one without `manager_approval`, now sends it as a report; the skill has no line on answering that.
4. **Docs:** the maestro-architecture skill still describes the manager review fallback as "`of` prints nothing", without the exit 0 condition. Left to the documentation step.
