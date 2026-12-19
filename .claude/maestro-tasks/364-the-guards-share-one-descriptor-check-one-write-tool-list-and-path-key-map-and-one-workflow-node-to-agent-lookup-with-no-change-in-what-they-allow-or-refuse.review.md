# Direction brief — task 364, round 1

## Goal
No-behaviour-change refactor: one descriptor-check helper, one write-tool list and path-key map, one node-to-agent lookup; bookkeeping lists commented, not merged.

## Deviations
- The node-to-agent lookup (`nodeById`, `nodeInstance`, `nodeAgent`) lives in `success-path.ts` (exported) rather than a new module; handoff-routes and handback-judge import it.
- On malformed config only: an instance with no `name` used to match an agent node with no `instance` via the plain `find`; the shared lookup no longer matches that pair. Valid configs behave the same.
- The handoff-routes label fallback is written at the call site as `nodeAgent(...) ?? node.instance` instead of an option on the lookup.

## Decisions
- New `descriptor-check.ts` (imports only node:fs): `openCheckedFile` = O_NOFOLLOW open + fstat regular file with nlink 1; closes the fd on every refusal. Each caller keeps its own path walk, cap, result shape; report-reconcile keeps race 310 and its refusal text.
- New `write-tools.ts` (no imports): `WRITE_TOOLS` (Write, Edit, MultiEdit, NotebookEdit) and `WRITE_TOOL_PATH_KEYS`. write-scope re-exports the list. Membership-only uses, so the order change is inert.
- Left alone on purpose: hook matcher strings, session-scope BOUNDED_TOOLS/FILE_KEYS, agent-sdk SESSION_DISALLOWED_TOOLS, repl-code TOOL_NAMES, write-scope PATH_KEYS, gate-project config read, worktree-footprint pinned acts, plan.ts.

## Touches
apps/maestro/src/core: descriptor-check.ts (new), write-tools.ts (new), manager-menu.ts, report-reconcile.ts, approval-guard.ts, write-scope.ts, handoff-label.ts, channel-write-guard.ts, worktree-write-guard.ts, epic-boundary.ts / landing-guards.ts / merge-trust.ts (comments), handoff-routes.ts, handback-judge.ts, success-path.ts. Rebuilt libs maestro-session, maestro-epic, maestro-report-reconcile, maestro-rule-move (no bundle gained a require). plugin.json 0.16.127 → 0.16.128.

## Sibling impact
- Task 351 (blocked by this) can build on the exported lookup in success-path.ts.
- Merge-request side-files task: landing-guards.ts got comments only; whichever lands second re-bumps and reruns refresh:runtime.
- .claude/scripts mirrors are stale until the host runs `pnpm refresh:runtime` (parity test fails only for that).

## Questions
- Is `success-path.ts` an acceptable home for the shared lookup, or should it move to its own module?
- Proposed guarded-files.txt lines (the user adds): apps/maestro/src/core/descriptor-check.ts, apps/maestro/src/core/write-tools.ts
