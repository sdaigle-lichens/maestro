# A renamed fork keeps its template's role, handoff templates and report format, and a project agent such as test or scribe can be forked

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today a renamed project fork of an agent (346's reviewer-cold is one) is treated as an unknown agent wherever Maestro gives a role by a hard-coded agent name, and a project agent cannot be forked at all. Make a fork behave like its template everywhere a role, a handoff template or a report format is looked up, and let the fork path copy a project agent that has its own fork record. This is the first part of the design in .claude/maestro-tasks/notes/349-sizing.md (option A; the user's choice is recorded at the end of the note: this part now, the generator and named steps later in a separate task). Read that note's items 2, 3 and 4 first; its file and line references were checked twice.

Roles follow the template: one shared lookup gives an agent's role as its fork record's template name, else its own name, reading the fork records of the project dir and of the worktree's main checkout (the same roots the channel write guard already reads, because an ignored-mode worker worktree copies the agents but not the fork records). Every caller gets the main-checkout roots, including the pure handoff-route code that the orchestrator render and the inject hook call. Apply it to the test hints (a builder-role fork sends hints; a hint meant for a later test-role step goes to that step's own agent, whose lane it reads), the report format (a code fallback when the injected report is collected: a fork with no report of its own gets its template's; no config write), the scribe skill-gap path (a scribe-role fork reads and acknowledges only the gap reports in the scribe lane, never the base scribe's payloads; writers keep writing to the scribe lane and no lane is renamed), the deliberately-unrouted hand-back rule, and the one place in the workflow drift script that still compares the core role by name.

Handoff pair fallback, at resolve time only, inside the one shared payload-route resolver so every caller agrees (the inject hook, the stop hook's missing-payload check, the resume-target script and the task-status script; each passes the main-checkout reference): when a pair involving a fork resolves no template in any tier (project file, global store, seed), the pair with the fork's template name is tried instead, both when the fork receives and when it sends. A project file for the fork's own pair always wins, so the cold review's slim pair is unchanged. Handoff sync, in the app and in the terminal installer, writes no file for a fork's pair.

Forking a project agent: the fork path (the app's agents page and the terminal fork command share it) accepts a project agent under a new name when that agent has its own fork record (test and scribe here, both same-name forks of the plugin's agents); a same-name fork is still refused. The body comes from the project's own file. The new record copies the base's record field for field (source tier, source plugin, plugin version, template body hash, template body, acknowledged state), changing only the agent name and the fork date, so the fork follows the plugin template exactly as its base does and its template name resolves to the base. A project agent with no fork record of its own is refused with a message saying why; a project tier for such records is out of scope here. The canvas picker and the agents page offer the fork.

Plugin code changes: the TypeScript sources and the hand-written plugin scripts, generated libs rebuilt, the plugin's patch version bumped, the tracked runtime mirrors and the rendered orchestrator refreshed (the user runs ! pnpm refresh:runtime) and the parity test run. Tests for each lookup with a renamed fork and with no fork records, for the fallback order, and for a worker worktree without fork records.

## Acceptance criteria

- [ ] A renamed fork of backend sends test hints, and a hint meant for a later renamed fork of test is routed to that fork's own lane; tests cover both
- [ ] A renamed fork with no report entry of its own receives its template's mandatory report format at start
- [ ] A renamed fork of scribe reads and acknowledges skill-gap reports in the scribe lane and no other entry there, and its partial hand-back is accepted like scribe's; gap writers still write to the scribe lane
- [ ] The workflow drift script counts a fork of a core agent as core in every place, including the step mapping
- [ ] Role lookups resolve from a worker worktree whose own fork records are missing, through the main checkout's records
- [ ] A pair with no template for a fork resolves its template's pair, in both directions; a project file for the fork's own pair wins; handoff sync writes no file for a fork's pair
- [ ] The stop hook's missing-payload check, the resume-target and task-status scripts and the inject hook agree on a fork's pair, including from a worker worktree
- [ ] Forking test or scribe under a new name succeeds from the app and from the terminal, copies the project file's body, and writes a record equal to the base's except name and date; a same-name fork and a project agent without a record are refused with a clear message
- [ ] After a plugin bump that does not change test, a fork of test is not reported as having an update
- [ ] The existing reviewer-cold fork behaves exactly as before (its own pair files, confinement, lane)
- [ ] plugins/maestro/.claude-plugin/plugin.json gets a patch bump; libs are rebuilt and the parity test passes after pnpm refresh:runtime

## Touched surfaces

- apps/maestro/src/core/fork-template.ts (new shared role lookup; owner of the helper)
- apps/maestro/src/core/handoff-routes.ts, handoff-payload.ts, handoff-channels.ts, handback-gate.ts, handoff-sync.ts, agent-fork.ts, agent-fork-record.ts, channel-write-guard.ts (export roots)
- apps/maestro/src/core/plugin-entries/maestro-agent-fork.ts (terminal fork)
- apps/maestro/src/renderer (instance picker, agents page fork affordance)
- plugins/maestro/scripts/maestro-inject-agent-context.js, maestro-subagent-log.js, maestro-resume-target.cjs, maestro-task-status.cjs, maestro-workflow-drift.cjs, maestro-install.js
- plugins/maestro/scripts/lib/*.cjs (generated), the .claude/scripts mirrors and the rendered .claude/skills/maestro/SKILL.md (HANDOFFS)
- plugins/maestro/.claude-plugin/plugin.json (version; this task bumps it)
- blocked by 348 (shares the hand-back judge, maestro-subagent-log.js, maestro-task-status.cjs, the rendered orchestrator, libs, mirrors and version) and by 349 (its note holds the design and the user's choice)

## Blocked by

- `348-after-each-hand-back-the-orchestrator-gets-its-next-action-from-code-instead-of-looking-it-up.md`
- `349-a-sizing-says-what-it-takes-to-place-one-agent-at-several-named-steps-of-a-workflow-each-backed-by-its-own-generated-agent.md`
