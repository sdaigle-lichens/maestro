# One agent can be placed at several named steps of a workflow, each backed by an agent Maestro generates and keeps in step

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The user confirmed on 2026-12-24 that the workflow has been tested enough, so the stability wait is over and this task belongs to the token-saving epic. The epic's hold decides when it starts. Build the rest of option A from .claude/maestro-tasks/notes/349-sizing.md: items 1 to 9 and the review findings folded into it (item 10 was settled as option A: only reused steps are generated; the user's choices are recorded at the end of the note). Reuse 350's role lookup, pair fallback and report fallback; do not build a second path for them. This task's own new pieces are the generator, the generated record and its sync skip, the project tier for records, the slim pair for paths only, the meeting and metrics filters, the UI, the guard and the migration.

The user places an agent a second time in a workflow and names the step ("cold review") and a one-line description; Maestro generates a project agent <base>--<step-slug> from the base's current file (the project's own copy first), names the instance after it with the step text stored on the instance, and regenerates it on every save from the app and from the terminal paths. Generation runs inside the orchestrator render script, which every save path already calls outside the sandbox. Each generated agent gets a fork record marked generated, copying the base's tier (or a project tier when the base has no record) and stamping the acknowledged template state at each regeneration so older apps do not offer to overwrite it; fork sync skips generated records; orphans are removed. When a step is named, the canvas asks for the builder's notes: full, paths only (the generator writes a slim pair) or none; default full, paths only for a channel-only base. The app's agent lists and workflows page hide generated agents (the base shows its steps) and resolve avatar, type and tag through the base. The canvas, instance picker and workflow spec syntax accept a named step; a second step with the same name in one workflow is refused, and the same step in another workflow reuses the instance. The duplicate validator's message changes and a check flags a step whose agent file is missing. The plan that 348 builds must find a generated step through its instance's agent, not by the base agent's name.

Before the guard: probe, with a throwaway HOME or by asking the user, whether Claude Code loads a new agent file mid-session and whether PreToolUse runs before its own unknown-agent check, and record the result. Then a PreToolUse guard on Agent refuses a generated step's agent whose file is missing, with the instruction to save or run /maestro-update, commit and start a new session, registered in the plugin hooks and both install manifests; the orchestrator template tells the user to start a new session when Claude Code reports a generated agent not found, and never falls back to the base. Finally convert 346's reviewer-cold to reviewer--cold-review (paths only), including the guard-design skill lines, which the user edits.

Plugin code, app UI, templates and tests change; patch bump, libs rebuilt, mirrors refreshed, parity test.

## Acceptance criteria

- [x] The user has confirmed Maestro is stable before this task starts, and the task records when (confirmed 2026-12-24)
- [ ] Placing reviewer a second time as "cold review" generates .claude/agents/reviewer--cold-review.md and its record from every save path, and saving again after the base changes updates it
- [ ] Generated agents are hidden from the app's agent lists and checklist, never offered for fork sync, and an older app sees them as in step
- [ ] A named step's builder-notes choice controls what its agent receives; a channel-only base defaults to paths only
- [ ] A run with a generated step (reviewer--cold-review) advances 348's plan on that step's report, through its instance's agent
- [ ] The probe results are recorded, and dispatching a generated step whose file is missing is refused with the regenerate, commit and new-session instruction
- [ ] reviewer-cold is converted and the Backend workflow's cold review runs as reviewer--cold-review with the same confinement and payload
- [ ] plugin.json gets a patch bump; libs rebuilt; parity test passes after pnpm refresh:runtime
- [ ] After the conversion, the cold-review route is still taken at the manager review: task 395's reproduction test still passes with the node renamed to reviewer--cold-review (added 2026-12-21 by the token-saving manager)

## Touched surfaces

- apps/maestro/src/core/ (new generated-agents.ts; contracts.ts, agent-fork-record.ts, agent-sync.ts, save.ts, config-validate.ts, workflow-spec.ts, meeting-mode.ts, hook-registrations.ts, install.ts)
- apps/maestro/src/renderer (workflow canvas, instance picker, workflows page, agents page)
- plugins/maestro/scripts/maestro-render-orchestrator.cjs, maestro-install.js, new step guard script; plugins/maestro/hooks/hooks.json
- plugins/maestro/templates/maestro/SKILL.md
- .claude/maestro.json, .claude/agents, .claude/handoffs, .claude/agent-forks.json (reviewer-cold migration)
- .claude/skills/guard-design/SKILL.md (user's hand)
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version; this task bumps it)

## Blocked by

- `350-a-renamed-fork-keeps-its-template-s-role-handoff-templates-and-report-format-and-a-project-agent-such-as-test-or-scribe-can-be-forked.md`
- `348-after-each-hand-back-the-orchestrator-gets-its-next-action-from-code-instead-of-looking-it-up.md`
- `364-the-guards-share-one-descriptor-check-one-write-tool-list-and-path-key-map-and-one-workflow-node-to-agent-lookup-with-no-change-in-what-they-allow-or-refuse.md` (added 2026-12-19 by the token-saving manager: 364 moves the workflow node to agent lookup this task extends into one shared function)
- `395-the-orchestrator-takes-the-cold-review-step-after-the-manager-review-and-a-malformed-hand-off-label-is-caught.md` (added 2026-12-21 by the token-saving manager: 395 fixes the cold-review route this task renames)
