# The maestro-manager can manage a lone task that belongs to no epic

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Today /maestro-manager only coordinates an epic: every maestro-epic command keys its state, inbox, workers, approvals, review verdicts, ready list and spawning by an epic slug, and a task in no epic has no manager. Let the user start /maestro-manager with a task (its number or file name) that belongs to no epic, and have that session manage it exactly as it manages an epic's task (spawning its one worker, receiving its reports and manager review requests, answering approval requests, the host merge of a containerized worker), without creating an epic: the user explicitly rejected wrapping the task in a one-task epic. Agreed design (from a code-architecture-design pass): a manager scope is either an epic or a single task. Every maestro-epic command that takes an epic slug also accepts a task scope written task:<NNN> (epic slugs cannot contain a colon, so the two never collide), so the manager skill learns no second command set. A new command opens or resumes a task scope and records the manager (the task-scope counterpart of create and set-manager); it refuses a task that already belongs to an epic and names that epic's manager instead. One lookup from a task to its scope (its epic if it has one, else its task scope if one exists, else none) replaces the epic-only lookup used for reports, approval routing, review verdicts and merges, so workers report exactly as they do today. A task scope's state lives in its own folder outside .claude/epics (for example .claude/managed-tasks/<NNN>/), so epic listings and the app's epic views never show it; it reuses the same lock, stamp and container freshness checks. A task scope has no EPIC.md, no epic start/end boundaries, no merge-plan table and receives no cross-epic notes (note refuses it); ready lists only its one task with a cap of 1. Linking a task to an epic is refused while its task scope has a live manager, and allowed after its worker is finished. Verified (ticket review, 2026-12-10): the manager is started as /maestro:maestro-manager (the plugin skill is registered under that name and has no project copy). Includes the TypeScript changes in the epic core and the maestro-epic plugin entry, the rebuilt plugin lib and its tracked .claude/scripts mirror (pnpm refresh:runtime, or hand the user that command if sandboxed), the parity test, the maestro-manager skill text (how to start on a lone task and what is not available there), the task-queue and maestro-architecture concept skills, a plugin patch version bump, and tests.

## Acceptance criteria

- [ ] /maestro-manager given a task in no epic manages it with no folder created under .claude/epics and the task's epic field unchanged
- [ ] Every maestro-epic command that takes an epic slug accepts task:<NNN>; existing epic behaviour and its tests are unchanged
- [ ] A worker of a lone managed task reports, requests manager review and requests approval exactly as an epic worker does, and they reach that task's manager
- [ ] Starting a task scope on a task that belongs to an epic is refused, naming the epic and its manager
- [ ] A task scope has no boundaries, merge-plan table or cross-epic notes (note refuses it), and ready lists only its task with a cap of 1
- [ ] Linking a task to an epic is refused while its task scope has a live manager and allowed once its worker is finished
- [ ] The maestro-manager skill says how to start on a lone task and what is not available there; the task-queue and maestro-architecture concept skills describe the task scope
- [ ] The plugin version gets a patch bump, the plugin lib is rebuilt and its mirror refreshed, the parity test passes and the full suite is green

## Touched surfaces

- apps/maestro/src/core/epics.ts (scope lookup and task-scope state)
- apps/maestro/src/core/epic-boundary.ts (task scope has no boundaries)
- apps/maestro/src/core/plugin-entries/maestro-epic.ts and its tests
- plugins/maestro/scripts/lib/maestro-epic.cjs (generated) and .claude/scripts/maestro-epic.cjs (mirror)
- plugins/maestro/skills/maestro-manager/SKILL.md
- .claude/skills/task-queue and .claude/skills/maestro-architecture (concept skills)
- plugins/maestro/.claude-plugin/plugin.json (version, patch bump, shared)
- Overlap with task 230 on the plugin version only: parallel OK, merge order 230 then this task, this task rebases and takes the next patch version
- Overlap with the Epics/Tasks tabs task: that task only reads epics.ts (listEpicSummaries, showEpic); parallel OK, merge order this task then the tabs task, which rebases

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q005 (2026-12-18T00:23:07.808Z)

Question:

> # Task 235: host refresh needed before the commit stop
>
> The plugin changes for task 235 are complete: the regenerated libs, maestro-approval-guard.js, maestro-install.js, maestro-task-status.cjs, maestro-epic.cjs, maestro-epic-channel.cjs and maestro-worker-runtime.cjs. The container cannot write `.claude/scripts` or `.claude/settings.json`, so please have the user run this on the HOST, exactly:
>
>     ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-235 refresh:runtime
>
> Until it runs, `parity.test.ts` and the mirror copy check in `worktree-merge.test.ts` fail on the stale mirrors, which is expected. Once you tell me it has run, I re-run the parity test and the affected tests, then send the commit request.
>
> What I would otherwise assume: nothing; I wait for it before the commit stop.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-235 refresh:runtime on the host. Rerun the parity test and the affected tests, then send your commit request.
