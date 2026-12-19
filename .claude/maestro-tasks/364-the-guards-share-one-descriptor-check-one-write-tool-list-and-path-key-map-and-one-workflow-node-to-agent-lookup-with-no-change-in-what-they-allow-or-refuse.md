# The guards share one descriptor check, one write-tool list and path-key map, and one workflow node to agent lookup, with no change in what they allow or refuse

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

A code refactor of guard and routing code with no behaviour change, plus tests, a lib rebuild and a plugin patch version bump. (a) The checked open of a worker-writable file in the manager's review-file read (manager-menu withSafeReviewFd) and the report reconciler's project-file read (report-reconcile readProjectTextFile) share one helper for the descriptor checks only: an O_NOFOLLOW open, then fstat confirming a regular file with one link. Each caller keeps its own path walk, result shape, size cap and exclusions; report-reconcile keeps its documented accepted race (310). The gate-project config read and the worktree-footprint pinned-folder write are out of scope (they are different mechanisms, guard-design rows 8 and 28). (b) The four-tool list Write/Edit/MultiEdit/NotebookEdit (today in approval-guard, write-scope and handoff-label) and the write-tool path-key map (today in channel-write-guard and worktree-write-guard) each come from one export in a new module with no imports, so no hook bundle gains imports (worktree-write-guard must stay fs/path only). (c) The bookkeeping lists in epic-boundary, landing-guards (BOOKKEEPING_DIRS, isBookkeepingPath) and merge-trust (isBookkeepingMove) are NOT merged: they match different paths on purpose; each gets a comment naming the others and saying how and why it differs. (d) The lookup from a workflow node to its bare agent type through workflow_instances becomes one exported function used by handoff-routes (agentOfNode, agentOf, both nodeById copies), handback-judge and success-path's instByName where it is the same lookup. handoff-routes' label falls back to node.instance when no instance is found while the other copies return null: keep both behaviours (an option or a separate wrapper). plan.ts is not edited. The new shared modules are guard code: the done report proposes the line(s) for .claude/skills/guard-design/guarded-files.txt, which the user adds (a user-only surface). Rebuild the plugin libs, bump the plugin patch version, and refresh the runtime mirrors.

## Acceptance criteria

- [ ] manager-menu and report-reconcile use one shared descriptor-check helper; each call site refuses exactly what it refused before, shown by a test per site (symlink, hard link, non-regular file, and for manager-menu a swapped parent).
- [ ] The four-tool list and the path-key map each have one export, in a module with no imports; no other copy remains under apps/maestro/src/core.
- [ ] No plugin bundle under plugins/maestro/scripts/lib gains an import it did not have (compare the bundles' require lists before and after).
- [ ] The three bookkeeping lists behave exactly as before and each carries a comment explaining how it differs from the others.
- [ ] One exported node-to-agent lookup is used by handoff-routes and handback-judge (and success-path where equivalent); handoff-routes' label still falls back to node.instance; plan.ts is unchanged.
- [ ] The done report proposes the guarded-files.txt line(s) for the new shared module(s).
- [ ] Existing guard, routing and parity tests pass; plugin.json patch bumped; libs regenerated and mirrors refreshed.

## Touched surfaces

- apps/maestro/src/core/manager-menu.ts, report-reconcile.ts
- apps/maestro/src/core/approval-guard.ts, write-scope.ts, handoff-label.ts, channel-write-guard.ts, worktree-write-guard.ts
- apps/maestro/src/core/epic-boundary.ts, landing-guards.ts, merge-trust.ts (comments only)
- apps/maestro/src/core/handoff-routes.ts, handback-judge.ts, success-path.ts
- new shared modules: descriptor-check helper and write-tool constants (owner: this task)
- tests under apps/maestro/test/core
- .claude/skills/guard-design/guarded-files.txt (proposed line, the user adds it)
- plugins/maestro/scripts/lib/*.cjs (generated), .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version)
- Merge before lone task 351 (351 is blocked by this task: it reshapes workflow-instance lookups)
- parallel OK with the merge-request side-files task: landing-guards.ts gets comments only here; whichever merges second re-bumps and reruns refresh:runtime

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q027 (2026-12-19T14:38:23.341Z)

Question:

> # Task 364: host refresh:runtime needed before the commit stop
>
> The plugin changes are complete (libs rebuilt: maestro-session, maestro-epic, maestro-report-reconcile, maestro-rule-move; plugin.json 0.16.127 -> 0.16.128). The .claude/scripts mirrors are read-only in this container, so parity.test.ts fails only for the stale mirrors.
>
> Please have the user run on the HOST, exactly:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-364 refresh:runtime
>
> If unanswered: I wait and do not request the commit approval (parity would stay red only for the missing refresh). Once it has run, I re-run the parity test and the affected tests, then send the commit request.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-364 refresh:runtime on the host. Re-run the parity test and your affected tests, then send the commit request.
