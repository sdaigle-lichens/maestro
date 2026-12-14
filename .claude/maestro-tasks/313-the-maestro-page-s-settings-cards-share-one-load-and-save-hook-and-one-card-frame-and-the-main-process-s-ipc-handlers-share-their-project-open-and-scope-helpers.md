# The maestro page's settings cards share one load-and-save hook and one card frame, and the main process's IPC handlers share their project-open and scope helpers

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A refactor with no behaviour change, from the worker-services epic-end refactor scout (proposals 11, 5, 6 and 8).

The app's /maestro page has about 13 project-settings cards (project tags, task routing, worker model, open closed managers, manager spawn, manager channels, manager plain questions, worker runtime, worker image, worker secrets, worker services, and the like). Each one repeats the same code: load its slice when the viewed project changes, guarded by a cancelled flag; keep the saved value and a draft; compare them for a dirty state; save through its IPC call with an error toast; and draw the same bordered frame with an uppercase title. Each epic that adds a setting copies the pattern again, and a fix to one card (for example the worker-services reviewer's note that an invalid stored value cannot be cleared from the page) has to be repeated in every card. Pull that into one shared settings-slice hook and one card frame component, and move every card that fits the pattern onto them. A card whose behaviour does not fit (several fields, a read-only part, extra buttons) may use only the frame, or keep its own code with a one-line comment saying why. Each setting keeps its own IPC channels and config-model slice: this changes the renderer code only, not the contract.

In the main process's IPC handlers file, add three small helpers and use them everywhere the pattern occurs: one that returns the open project root or throws the existing "No project is open." error (about 23 copies today); one that maps the projectScoped flag to the current root or undefined (7 handlers: agent types, agent project tags, avatars); and one core function that builds the worker-runtime view (worker runtime, manager approval, approvals in manager, worker code mode) used by both the worker-runtime data handler, including its no-project default, and its set handler. Error messages, IPC channel names and returned shapes stay exactly as they are, including messages in source code.

This touches TypeScript in the renderer, the main process and core, and their tests. The existing renderer tests for the cards must still pass unchanged, apart from mechanical updates to imports. Add tests for the new hook and the worker-runtime view. Update the maestro-config-model skill (and electron-shell-invariants if it describes the IPC handler pattern) so a new setting's card is written with the hook and frame. No plugin file changes, so no plugin version bump.

Related, not in scope: task 213 unifies the duplicated core runtime helpers (isProcessAlive and others) and leaves the IPC handler helpers out, which this task covers.

## Acceptance criteria

- [ ] One shared settings-slice hook (load on project change with cancellation, saved and draft values, dirty state, save with an error toast) and one card frame component exist, and every /maestro settings card that follows the pattern uses them; any card left on its own code carries a one-line comment saying why
- [ ] No visible or functional change on the /maestro page: the existing renderer tests for the cards (worker image, secrets, services, manager spawn, channels, plain questions, open closed managers and the others) pass with at most import changes
- [ ] The IPC handlers use one project-root helper for every "No project is open." check, one scope helper for the projectScoped handlers, and one core worker-runtime view builder for the worker-runtime data and set handlers; channel names, error texts and returned shapes are unchanged
- [ ] New tests cover the shared hook (load, cancellation on project change, dirty state, save error) and the worker-runtime view builder (no-project default and a resolved config)
- [ ] The maestro-config-model skill says a new setting's card uses the shared hook and frame
- [ ] Full verification green at the landing

## Touched surfaces

- apps/maestro/src/renderer/src/routes/maestro.tsx (every settings card) and a new shared hook and card frame under apps/maestro/src/renderer/src (owner: this task)
- apps/maestro/src/main/ipc.ts (handler helpers); apps/maestro/src/core worker-runtime view builder (core, exported through apps/maestro/src/core/index.ts)
- apps/maestro/test/renderer card tests (imports only) and new tests for the hook and the view builder
- apps/maestro/.claude/skills/maestro-config-model/SKILL.md; apps/maestro/.claude/skills/electron-shell-invariants/SKILL.md if it covers the IPC handler pattern
- parallel OK with 263 (adds a prune button on the /maestro page): whichever merges second rebases and moves its card change onto the shared hook and frame
- parallel OK with 213 (core runtime helpers; ipc.ts handler helpers are out of its scope): no shared file expected; if both touch apps/maestro/src/core/index.ts, the second rebases

## Blocked by

None — can start immediately

## Manager direction

- 2026-12-14 (user, at manager review m004): the six cards left frame-only (manager spawn, manager channels, manager plain questions, worker image, worker secrets, worker services) also move onto the shared settings-slice hook. Their six renderer tests may be rewritten beyond imports so they check the cards through the shared hook instead of pinning each card's own load and save source lines. Behaviour stays unchanged. Everything else in the round-1 brief stands.
