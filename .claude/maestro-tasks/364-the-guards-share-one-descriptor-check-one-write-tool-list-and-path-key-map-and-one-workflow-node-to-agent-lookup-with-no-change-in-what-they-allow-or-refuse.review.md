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

## Commit request

Files (31):
- .claude/maestro.json
- .claude/scripts/lib/maestro-epic.cjs
- .claude/scripts/lib/maestro-report-reconcile.cjs
- .claude/scripts/lib/maestro-session.cjs
- .claude/skills/guard-design/SKILL.md
- .claude/skills/maestro-architecture/SKILL.md
- apps/maestro/src/core/approval-guard.ts
- apps/maestro/src/core/channel-write-guard.ts
- apps/maestro/src/core/descriptor-check.ts
- apps/maestro/src/core/epic-boundary.ts
- apps/maestro/src/core/handback-judge.ts
- apps/maestro/src/core/handoff-label.ts
- apps/maestro/src/core/handoff-routes.ts
- apps/maestro/src/core/landing-guards.ts
- apps/maestro/src/core/manager-menu.ts
- apps/maestro/src/core/merge-trust.ts
- apps/maestro/src/core/report-reconcile.ts
- apps/maestro/src/core/success-path.ts
- apps/maestro/src/core/worktree-write-guard.ts
- apps/maestro/src/core/write-scope.ts
- apps/maestro/src/core/write-tools.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/scripts/lib/maestro-epic.cjs
- plugins/maestro/scripts/lib/maestro-report-reconcile.cjs
- plugins/maestro/scripts/lib/maestro-rule-move.cjs
- plugins/maestro/scripts/lib/maestro-session.cjs
- scribe-output/guard-design.ast.json
- scribe-output/maestro-architecture.ast.json
- apps/maestro/test/core/descriptor-check-364.test.ts
- apps/maestro/test/core/success-path-364.test.ts
- apps/maestro/test/core/write-tools-364.test.ts

Proposed message:

```
refactor(guards): share one descriptor check, write-tool list and node-to-agent lookup (364)

- descriptor-check.ts: openCheckedFile (O_NOFOLLOW open + fstat regular, nlink 1), used by manager-menu withSafeReviewFd and report-reconcile readProjectTextFile
- write-tools.ts (no imports): WRITE_TOOLS and WRITE_TOOL_PATH_KEYS, the one copy for approval-guard, write-scope, handoff-label, channel-write-guard, worktree-write-guard
- success-path.ts exports nodeById/nodeInstance/nodeAgent, used by handoff-routes and handback-judge; label keeps its node.instance fallback
- bookkeeping lists in epic-boundary, landing-guards, merge-trust: comments only
- tests: descriptor-check-364, write-tools-364, success-path-364
- rebuilt plugin libs, refreshed mirrors; plugin 0.16.127 -> 0.16.128
- guard-design 2.28, maestro-architecture 2.43

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Verified

On the working tree over 640912b47a72bfdf3226f2f4861eebdd88e2dbd6 after the host's refresh:runtime: just typecheck exit 0; vitest on 12 affected files incl. parity.test.ts: 326 passed. Full verification left to the landing.

## Merge request

Branch task-364 at a01bf545e001f93ed288fc6e5a9e65220c20344a (task commit af81a16d merged with the handed base 7630378909afa8b78bcaa48078fc523249979387, clean, no conflicts).

Verified: `tested --base 7630378` ran `pnpm verify` on a01bf545e001f93ed288fc6e5a9e65220c20344a: exit 0, VERIFY PASSED, recorded GREEN. Full verification green on it.

Merge plan: the host merges task-364 into the default branch (--no-ff) and runs no project command. The branch changes host-run paths (.claude/scripts/lib mirrors, .claude/skills/guard-design and maestro-architecture, .claude/maestro.json runtimeVersion), so the merge needs the user's recorded answer for this commit.
