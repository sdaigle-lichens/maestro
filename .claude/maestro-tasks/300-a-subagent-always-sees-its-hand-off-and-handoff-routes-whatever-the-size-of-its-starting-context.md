# A subagent always sees its hand-off and HANDOFF routes, whatever the size of its starting context

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Claude Code caps a hook's injected output string (about 10,000 characters per the hooks docs, read through a summary: assumed, unverified) and gives the agent only a ~2,000-character preview plus a saved-file path when it is longer. The SubagentStart context Maestro builds for a workflow agent goes over that today: the measured sizes per agent, with and without a hand-off, in the main checkout and in a worktree session, are in `.claude/epics/host-workers/EPIC.md`, bullet 'Cut starting context, findings (2026-12-13)'. In the live check on task 291 (task 294's notes, post-mortem p001/p002) the @test agent saw only the preview, could not read the saved file from its sandboxed shell, never saw its HANDOFF labels, and ended with a label its step cannot route, while the hook had already retired the hand-off and logged it as delivered.

Design stop first: settle the exact limit (characters or bytes, per hook string or per event, whether the JSON wrapping counts, whether several SubagentStart hooks each get their own). Quote Claude Code's hooks documentation word for word if the worker can fetch it; otherwise prepare the probe steps (with a throwaway HOME, or for the user to run when the probe needs a login) and wait for the user's result. Record the limit with its source and date in the task notes.

Then make the hook keep every agent's starting context under that limit with a margin, at runtime, for any project (a project's own handoff and report files and the user's global defaults can be any length), not only for this repository's files. What must always reach the agent in full: its HANDOFF routing labels and the names of the payload files it is required to write. Anything that cannot fit (a large same-run hand-off, the payload shapes, the report format) is handed over by a path the agent can Read from its sandbox, never Claude Code's saved tool-results file. Content that has no file of its own (payload shapes or a report resolved from the user's global defaults database or the built-in seed) is written by the hook to a file the agent can read under a host worker's sandbox, and kept until the workflow run ends (not the agent's run: a resumed agent gets no injected context and must still be able to read the shapes and report its first run was pointed to), unless the design step regenerates them and names them in the orchestrator's resume message instead; the design step chooses where. A hand-off handed over by path is not retired or logged as delivered at SubagentStart: the start hook records it under the agent's id, it is retired when that agent's run ends (as a resumed agent's hand-off already is, 088), and the session log says it went by path, not by resume. Reordering parts alone is not enough: the whole output must fit. Scribe gap reports (kept until handled) and the restore of interrupted deliveries keep working.

The choice of approach (budgeting, moving parts to paths, splitting across hooks if the limit is per hook) is for this task's design step. Choosing to split across hooks is a design stop: it changes hook registration and settings, so the manager re-checks the overlap with containerized-workers task 290 before building.

Includes: the hook change and any helper it needs (generated plugin libs rebuilt if their source changes), tests, the developer skill maestro-architecture (channels, hooks, handoff contract, agent resume: 'inlined verbatim' becomes conditional), a patch bump of the plugin version, and the user's `pnpm refresh:runtime` then the parity test.

## Acceptance criteria

- [ ] The task notes record the exact output limit Claude Code applies to a SubagentStart hook, with its source and date: the documentation quoted word for word, or a probe with a throwaway HOME, or, when the worker can reach neither, the user's probe result
- [ ] A test runs the real hook for every agent in this project's workflows, in a main-checkout session, a host worktree session and a Docker session, with no hand-off and with a hand-off of at least 3,008 characters, and fails if any output exceeds the recorded limit minus its margin or lacks any of that agent's HANDOFF labels or required payload file names; the test never reads the real HOME
- [ ] A test with oversized project handoff and report files, and with oversized global defaults in a throwaway HOME, shows the output still fits and still holds every label; content with no file of its own is written to a file the agent can read under a host worker's sandbox and is removed when the workflow run ends
- [ ] A test: an agent resumed after a first run that got its shapes or report by path is pointed to a file that still exists
- [ ] A same-run hand-off too large to inline is named by an absolute path the agent can Read under the host-worker sandbox, is recorded under the agent's id at start, stays in its lane until that agent's run ends, and is then retired and logged as delivered by path (not as a resume); one that is inlined behaves as today
- [ ] A test: an interrupted run whose hand-off went by path is neither inlined twice nor lost when the agent is started again
- [ ] Small starting contexts are unchanged in content, and the existing hook tests (channels, test hints, scribe gap reports, resume deliveries, interrupted-delivery restore, worktree and Docker notes, team meeting) pass
- [ ] The done report gives the user a live host check that forces at least one by-path item (a hand-off larger than the inline budget, or the budget lowered for the check): a host worker's agent quotes its HANDOFF labels and content it could only get by reading that path, with no preview notice, and the check confirms the hand-off file is retired when the agent's run ends
- [ ] Plugin version bumped by a patch; generated libs and .claude/scripts mirrors current (parity test passes); the full verification is green at the landing

## Touched surfaces

- plugins/maestro/scripts/maestro-inject-agent-context.js and its .claude/scripts mirror
- possibly plugins/maestro/scripts/maestro-subagent-log.js (retire at run end) and maestro-resume-target.cjs, and apps/maestro/src/core handoff channel/payload helpers with their generated plugins/maestro/scripts/lib bundles
- only if the design step splits across hooks (a design stop): hook-registrations.ts, the plugin's hook manifest, the .claude/settings.json hook merge of refresh:runtime, the install and update flows
- apps/maestro/test/core (hook tests)
- .claude/skills/maestro-architecture (channels, hooks, handoff contract, agent resume)
- plugins/maestro/.claude-plugin/plugin.json (version), .claude/maestro.json runtimeVersion
- Parallel OK with 222 and 234 (shared: plugin.json, libs, mirrors, maestro-architecture): whoever merges second rebases and takes the next patch
- Cross-epic, parallel OK with agent-hand-offs 275 (both change the SubagentStop path of maestro-subagent-log.js and its mirror): whoever merges second rebases, takes the next patch and re-runs both tasks' SubagentStop tests. 225 in the same epic treats a symptom of this cause (missing payload shapes late in a run); related, not blocked
- Cross-epic: containerized-workers 292 rewrites the worktree and Docker notes of the same hook (its part 7): merge order this task then 292, which rebases and must keep this task's size test green (recorded in host-workers' EPIC.md and sent to containerized-workers' manager as a note)

## Blocked by

None — can start immediately

## Notes

The limit. Claude Code's hooks page (https://code.claude.com/docs/en/hooks, fetched 2026-12-14, section "Hook input and output > JSON output") says, word for word:

> A hook's `additionalContext`, `systemMessage`, and `initialUserMessage` strings, and its plain stdout, are capped at 10,000 characters:
> * **Scope**: Claude Code measures each string on its own, even when several hooks run for the same event. For JSON output, each field is measured separately; plain stdout is measured whole.
> * **Over the limit**: except for PreCompact stdout, Claude Code saves the output to a file in the session directory. It replaces the output with the file path and a preview of up to the first 2,000 characters.
> * **Reading the file**: Claude Code doesn't ask Claude to read the file, so keep anything Claude must always see within the cap.

The page does not say whether the JSON wrapping counts. The budget is therefore 8,500 characters on the `additionalContext` string (1,500 margin under the cap); `MAESTRO_CONTEXT_BUDGET` may only lower it.
