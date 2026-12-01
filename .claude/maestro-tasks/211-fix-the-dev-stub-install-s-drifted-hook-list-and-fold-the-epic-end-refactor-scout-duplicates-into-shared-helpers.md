# Fix the dev-stub install's drifted hook list and fold the epic-end refactor-scout duplicates into shared helpers

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Act on the refactor-scout result saved at .claude/epics/multi-epic-coordination/boundary/end-manual/code-graph-refactor-scout.md. The goal is a cleaner, leaner codebase and a faster test suite, with no behaviour change. Code changes in the desktop app's core and renderer TypeScript, tests, regenerated plugin libs where a bundled core module changes, and a plugin patch bump if anything under plugins/ changes.

The scout is an advisory Haiku scan and some of its claims may be wrong. Before changing anything, read the code each proposal names and confirm the duplication is real and that the two copies behave the same. Skip a proposal that does not hold and say why in the report. Do not change user-visible text, refusal messages or the bundle boundary: a core module bundled into a plugin lib must not start importing a module that drags in node-only or Electron code it does not already use.

In scope:
1. Bug: the renderer's dev-stub install report hand-copies the hook list and has drifted from the install's real hook registrations (4 hooks missing). Derive it from the install's registration list so it cannot drift again. Assumed, unverified: the renderer may import that value. If it cannot, move the list somewhere both can import.
2. One shared helper for each confirmed duplicate: the hook-removal loop in install and uninstall; one 'is this a Maestro hook' predicate used by install and uninstall; the allow/deny permission-rule add/remove functions; the realpath helper in install and hook-arbitration; the safe file write in manager-approval; the relative-path 'is inside' test in approval-guard and read-scope; the shared command-text walk in approval-guard's judges; the success-chain and condition-edge loops in seed's four workflow builders; the shared tail of closeTask and deleteTask; the tasks folder constant in uninstall; ConfigSlice and the IPC SaveInput union defined once; the renderer's bareSkillName and landing/PR skill name constants taken from one core definition (assumed, unverified: the renderer may import the core text module), then delete the equality-pin tests that existed only to keep the copies in sync; the two repeated three-line lists in the install report card.
3. Faster tests: where a helper now replaces copies, test the helper once and remove the tests that only duplicated each copy's coverage. Keep every test that checks a distinct behaviour. Report the suite's file count, test count and run time before and after.

Out of scope: the two shellQuote functions (landing-guards and worker-runtime). They behave differently, so merging them would change refusal text.

## Acceptance criteria

- [ ] The dev-stub install report lists the same hooks as the real install, from one source, with a test that fails if they diverge
- [ ] Each scout proposal in scope is either done (one shared definition, the copies removed) or skipped with a one-line reason in the report
- [ ] No user-visible message, refusal text or hook behaviour changes; the existing behaviour tests pass unchanged apart from tests removed as pure duplicates
- [ ] The renderer still imports only the core modules it is allowed to, and the plugin bundles do not grow new imports
- [ ] The report gives the test suite's file count, test count and run time before and after
- [ ] If a bundled core module changed: plugin libs rebuilt, parity test passes after the user's pnpm refresh:runtime, maestro plugin patch bump
- [ ] just verify is green

## Touched surfaces

- apps/maestro/src/renderer/src/dev-stub/maestro-install.ts
- apps/maestro/src/core/install.ts, uninstall.ts, hook-arbitration.ts, manager-approval.ts, approval-guard.ts, read-scope.ts, shell-commands.ts, seed.ts, tasks.ts, config.ts, text.ts, skill-lists.ts
- apps/maestro/src/shared/ipc.ts
- apps/maestro/src/renderer/src/utils/landing-skill.ts, components/install-report-card.tsx
- apps/maestro/test (helper tests added, duplicate and pin tests removed)
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors, if a bundled module changes
- plugins/maestro/.claude-plugin/plugin.json (version, patch, if plugins/ changes)
- parallel OK with 210 (shares generated libs, mirrors and plugin.json): merge order 210 then this task, this task rebases, rebuilds the libs and takes the next patch

## Blocked by

None — can start immediately
