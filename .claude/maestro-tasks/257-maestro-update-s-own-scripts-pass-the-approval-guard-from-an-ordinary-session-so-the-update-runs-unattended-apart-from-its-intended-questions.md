# maestro-update's own scripts pass the approval guard from an ordinary session, so the update runs unattended apart from its intended questions

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Requested by the user through the code-graph project's session (code-graph-85), 2026-12-06. Running /maestro-update in another project (runtime 0.16.3, plugin 0.16.27, an ordinary session, neither worker nor manager), the PreToolUse approval guard denied two of the skill's own commands, run exactly as the skill writes them: (1) the sandbox-allow script's dry run (`node <plugin scripts>/maestro-sandbox-allow.cjs .`), denied as running the epic CLI's `approve` / `approval-escalate`; (2) the installer (`node <plugin scripts>/maestro-install.js .`), denied as running the recording hook `maestro-human-review-gate`. Likely cause (inferred from the source, not traced live): since 228 the guard reads a file run through an interpreter and judges its text like an inline program. The sandbox-allow script holds the approve and approval-escalate command strings as sandbox entry values (verified: its lines 94 and 98), and the installer names the human-review-gate hook to register and copy it (verified: its lines 442, 444 and 767). Confirm the cause first, by reproducing both denials in a test.

Fix it so both commands pass the guard from an ordinary session without weakening what the guard protects. Any exemption must be tied to the plugin's own shipped scripts, never to a file name a session could copy, edit or recreate in the project. The guard already has a precedent: it accepts the epic CLI only when the file is byte-identical to the copy shipped beside the guard (assumed to be the right model to extend, unverified: the builder decides). A modified or copied script with the same name must still be judged by its text. The sandbox script's `--apply` stays the user's to run (it changes settings) and keeps whatever handoff it has today.

Then walk every other step of the maestro-update skill (render, agent forks, stale references, workflow drift, and any later `!` handoff the skill prints), and make the whole skill run without the user's help apart from the choices it is meant to ask about. The user reports that the render, agent-forks, stale-refs and workflow-drift steps were not blocked. Where a step can't run unattended for a reason other than the guard (a sandbox write, a settings `ask`), name it and the reason in the done report instead of working around it. This includes code changes in the guard (TypeScript source, rebuilt plugin libs and their `.claude/scripts` mirrors), regression tests, maybe edits to the maestro-update skill text, the maestro-architecture hooks documentation of the guard's known limits, and the plugin version bump.

## Acceptance criteria

- [ ] A test reproduces both denials on the current guard (the sandbox-allow dry run and the installer, each run as the maestro-update skill writes it, from an ordinary session) and passes after the fix
- [ ] Both commands are allowed from an ordinary session when the file run is the plugin's own shipped script
- [ ] A copy of either script outside the plugin's shipped location, or a shipped-name file whose text differs, is still judged by its text and still refused when it holds the protected strings (regression tests)
- [ ] The guard's existing refusals (approve / approval-escalate from a non-manager, running the recording hook, the record writers) are unchanged, and their existing tests pass
- [ ] The sandbox script's --apply is not made to run unattended
- [ ] Every other maestro-update step was checked from an ordinary session; the done report lists each step as runs unattended, asks the user by design, or blocked with the reason
- [ ] Plugin version bumped (patch), plugin libs rebuilt, parity test green, full suite green on the verified commit

## Touched surfaces

- apps/maestro/src/core/approval-guard.ts
- plugins/maestro/scripts/maestro-approval-guard.js and its .claude/scripts mirror
- generated plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors
- maybe plugins/maestro/skills/maestro-update/SKILL.md
- .claude/skills/maestro-architecture hooks sub-concept (guard known limits)
- apps/maestro/test (approval guard tests)
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 241 and install-update-hygiene 255 (same guard code): merge order 241, then this task, then 255; whoever merges second rebases and rebuilds libs. Version and libs overlap every open plugin task: whoever merges second rebases

## Blocked by

None — can start immediately
