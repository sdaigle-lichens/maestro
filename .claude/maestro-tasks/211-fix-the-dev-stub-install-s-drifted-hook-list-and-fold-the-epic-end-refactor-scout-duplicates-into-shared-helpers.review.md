# Direction brief: task 211

## Goal
Fix the dev-stub install report's drifted hook list (derive it from the install's real registration list, with a divergence test) and fold the confirmed refactor-scout duplicates into shared helpers, with no behaviour change. Report suite file count, test count and run time before and after.

## Deviations
None yet. This is a pre-implementation brief: the Refactor workflow puts the manager review before @refactor. The builder first confirms each scout proposal in the code and skips (with a one-line reason) any that does not hold.

## Decisions
- One shared definition per confirmed duplicate; copies removed. The two shellQuote functions stay as they are (out of scope).
- Renderer imports of core modules (hook list, text module) are assumed allowed. If not, the list moves to a module both can import.
- Bundled core modules must not gain node-only or Electron imports. If one changes: rebuild the plugin libs, patch-bump the maestro plugin, and the user runs pnpm refresh:runtime for the parity test.
- Helper tests replace per-copy duplicates; distinct-behaviour tests stay.

## Touches
apps/maestro: src/renderer/src/dev-stub/maestro-install.ts; src/core install.ts, uninstall.ts, hook-arbitration.ts, manager-approval.ts, approval-guard.ts, read-scope.ts, shell-commands.ts, seed.ts, tasks.ts, config.ts, text.ts, skill-lists.ts; src/shared/ipc.ts; renderer utils/landing-skill.ts and components/install-report-card.tsx; test/. Possibly plugins/maestro (generated libs, plugin.json patch).

## Sibling impact
Task 210 shares the generated libs, the mirrors and plugin.json. Merge order is 210 then 211; 211 rebases, rebuilds the libs and takes the next patch.

## Questions
None.
