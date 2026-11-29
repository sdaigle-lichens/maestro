# The human-review gate stops the step even when the session runs from a subfolder of the checkout

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Found by task 189's reviewer by reading the code, not run (report r015): the human-review gate hook fails open when the session's working directory is a subfolder of a checkout rather than its root, for example a worker started in `apps/maestro/`. In that case the gate does not recognise the project (it compares the payload's cwd against the project directory, assumed, unverified), so a human-review stop that should prompt the user is passed through. This hits host workers too, not only Docker ones.

First reproduce it with a test (a session cwd below the project root, and below a task worktree's root). Then make the gate resolve the project from any folder inside the checkout or the task worktree, and fail closed (ask the user) whenever it cannot tell whether a stop applies, rather than letting it through. Check the other gate and approval hooks for the same cwd assumption and fix the ones that have it. Includes the hook script code, generated libs if a shared helper changes, tests including messages in source code, the `.claude/scripts` mirrors (the user runs `pnpm refresh:runtime`), and a plugin patch bump.

## Acceptance criteria

- [ ] A test reproduces the fail-open from a subfolder cwd before the fix, and passes after it
- [ ] The human-review gate prompts from the checkout root, a subfolder of it, a task worktree and a subfolder of that
- [ ] When the gate cannot resolve the project or the task, it asks instead of passing the stop
- [ ] Other gate and approval hooks with the same cwd assumption are fixed or shown not to have it
- [ ] plugins/maestro/.claude-plugin/plugin.json gets a patch bump, generated libs rebuilt, full suite green

## Touched surfaces

- plugins/maestro/scripts/maestro-human-review-gate.js
- other approval or gate hooks under plugins/maestro/scripts/ that resolve the project from cwd
- generated libs and .claude/scripts mirrors (if a shared helper changes)
- plugins/maestro/.claude-plugin/plugin.json (version, shared): parallel OK with 185, merge order 185 then 190, 190 rebases

## Blocked by

None — can start immediately

## Post-Mortem

- **Problem:** The full suite failed on 5s timeouts under parallel load in several runs (30 failures in the worst one), with the affected files passing alone; the review step waited until a run after the rebase was green.
  **Fix:** none
- **Problem:** `@test` ended once with no `HANDOFF:` line and once with `HANDOFF: success (@reviewer)`, which matches no route; the orchestrator's resume message ("Success routes to @reviewer") probably prompted the suffix.
  **Fix:** none
- **Problem:** The orchestrator dispatched `@test` as the plugin's `maestro:test` instead of the project's forked `test` agent named in maestro.json; the injected skill `test-maestro-desktop` did not resolve in the second test round.
  **Fix:** none
- **Problem:** Task 185 merged mid-run with its own project-root lookup, forcing a rebase, a unification of the two walks and a second test round, with user-run git commands because the sandbox blocked staging.
  **Fix:** none
