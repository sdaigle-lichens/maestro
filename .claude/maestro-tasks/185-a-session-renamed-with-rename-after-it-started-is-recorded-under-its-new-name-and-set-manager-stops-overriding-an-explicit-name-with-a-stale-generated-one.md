# A session renamed with /rename after it started is recorded under its new name, and set-manager stops overriding an explicit name with a stale generated one

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Reported by the code-graph repo's epic manager on runtime 0.15.17. The user renamed a running manager session with /rename. Running `maestro-epic.cjs set-manager <slug> <new name>` afterwards still recorded `maestro-mgr-<id8>`, the name generated from the session id, both with and without the name argument. No live session has that name, so a worker resolving its manager through ListAgents finds nobody. The same staleness hits a worker renamed after its claim.

The cause: the session-name record in the session's session.json follows a first-entrance-wins rule (`113`). A custom title (`--name`, or a /rename made before the first Maestro entrance) is respected, but a /rename made after the name was recorded never replaces it. Every command that records the caller's own name (set-manager, create --manager, report --from, note --from, ack --by, and the claim) prefers that stored name over a passed one, so an explicit argument loses to the stale generated name.

Wanted:

1. When a hook sees a session title that differs from the stored name (the payload's session_title on UserPromptSubmit or SessionStart, assumed, unverified: check that a /rename made mid-session shows up there on the next prompt), and the title is the user's own (not the generated maestro-<id8> or maestro-mgr-<id8>), it replaces the stored name. The hooks still never overwrite a custom title with a generated one.
2. An explicit name passed to set-manager or create --manager wins over a stored name that is only the generated one. A stored custom name still wins over a typed one, keeping 113's protection against a session typing the wrong name.
3. After a rename, re-running set-manager records the new name. Existing epic and claim records are not rewritten on their own; the manager re-running set-manager is the documented way to update an epic. Say so in the maestro-manager skill's line about the hook keeping the name the user gave.

Add tests, including messages in source code. Rebuild the generated plugin libs and bump the maestro plugin's patch version. The repo's .claude/scripts mirrors are refreshed by the user with pnpm refresh:runtime.

## Acceptance criteria

- [ ] A session whose title changes to a user-chosen name after its first Maestro entrance has the new name in session.json after the next hook that carries the title; a test covers it
- [ ] A generated name (maestro-<id8>, maestro-mgr-<id8>) never replaces a custom one; a test covers it
- [ ] set-manager <slug> <name> records <name> when the stored name is the generated one, and records the stored custom name when there is one; tests cover both
- [ ] After a /rename, set-manager with no name argument records the new name (checked live, or the exact steps for the user are stated in the result)
- [ ] The maestro-manager skill states that a renamed manager re-runs set-manager to update the epic
- [ ] Generated libs rebuilt, plugin.json patch-bumped, full suite green

## Touched surfaces

- apps/maestro/src/core/session-name.ts
- plugins/maestro/scripts/lib/maestro-session.cjs (generated)
- plugins/maestro/scripts/maestro-epic.cjs (preferOwn / set-manager)
- plugins/maestro/skills/maestro-manager/SKILL.md
- plugins/maestro/.claude-plugin/plugin.json (version, shared)
- .claude/scripts mirrors (user runs pnpm refresh:runtime)
- merge order: after 183 (both bump plugin.json and rebuild libs); 185 rebases

## Blocked by

- `183-a-handoff-label-tolerates-surrounding-quotes-and-punctuation-and-test-edits-scribe-cannot-make-get-routed-to-test.md`
- `189-a-docker-worker-sees-the-main-checkout-s-current-git-state-and-never-overwrites-the-host-s-index-or-refs.md`

## Post-Mortem

- **Problem:** The ticket stated a cause (a later /rename never replaces the stored name) that the code and an existing test already contradicted; a live check confirmed the rename is recorded. The original report's cause is still unproven.
  **Fix:** none
- **Problem:** The first implementation's new project-directory lookup left both name-hook copies silent in a linked worktree; the reviewer caught it because the worktree test ran the main checkout's copy.
  **Fix:** none
