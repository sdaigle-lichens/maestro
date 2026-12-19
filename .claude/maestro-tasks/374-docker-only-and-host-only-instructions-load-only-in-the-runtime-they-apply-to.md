# Docker-only and host-only instructions load only in the runtime they apply to

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Every session today loads both the Docker-worker and the host-worker instructions. Paragraphs that mention Docker add up to at most 25.8 KB of the orchestrator, 44 KB of the 79.5 KB maestro-manager skill and 6.2 KB of the 25 KB land-the-task skill (upper bounds: the counts overlap and some paragraphs mix both). (1) Orchestrator: Step 2's container paragraphs, Step 8's container half and any container text left after the stop-instructions task are chosen by MAESTRO_WORKER_RUNTIME, printed by a project-copy command in .claude/scripts (refreshed with the template, never only by the installed plugin's `worktree` print), with an exact read condition in the always-loaded line. (2) maestro-manager: Docker-worker handling (replying to a containerized worker, the containerized merge and merge turn, Docker cleanup) moves to references/ files whose read trigger is per worker (its recorded runtime), never the project's current worker_runtime, because one manager can handle workers launched under different runtimes. Preferably the epic's reports/show output prints the worker's recorded runtime and the reference to read. (3) land-the-task: its Docker passages (step 0, the merge turn) move the same way. Skill-file edits, possibly code changes in the epic reports/show output (plugin-entries, then regenerate the libs and run refresh:runtime), tests, and a plugin.json patch bump. A new `!` line, if one is needed, is listed with its allowed-tools entry for the user.

## Acceptance criteria

- [ ] A host-only manager or worker session loads none of the moved Docker text, and a Docker session none of the moved host-only text
- [ ] Each moved paragraph is listed with its exact read condition; no rule or edge case is lost (epic quality bar)
- [ ] The manager's read triggers depend on each worker's recorded runtime, never on the current maestro.json worker_runtime
- [ ] Byte counts before and after are reported for the orchestrator, maestro-manager SKILL.md and land-the-task SKILL.md; the maestro-manager SKILL.md does not grow
- [ ] Wording tests that pin moved rules follow them to their new place
- [ ] pnpm refresh:runtime has run (or is handed off) and the parity test passes

## Touched surfaces

- plugins/maestro/templates/maestro/SKILL.md and rendered .claude/skills/maestro/SKILL.md
- plugins/maestro/skills/maestro-manager/SKILL.md and references/
- plugins/maestro/skills/land-the-task/SKILL.md and references/
- apps/maestro/src/core epics reports/show output (maybe) -> libs and .claude/scripts mirrors (generated)
- apps/maestro/test/core
- plugins/maestro/.claude-plugin/plugin.json (version)
- shares maestro-manager SKILL.md with the manager-reload task: parallel OK, whichever merges second merges main in and re-applies its edits on the other's wording, re-bumps and reruns refresh:runtime

## Blocked by

- `373-each-orchestrator-stop-prints-its-full-instructions-when-first-reached-instead-of-loading-them-with-every-run.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q042 (2026-12-19T22:37:52.489Z)

Question:

> # 374: please run pnpm refresh:runtime on the host
>
> The libs are final: @backend rebuilt maestro-epic.cjs and maestro-stop-instructions.cjs, and @test changed nothing in src/core. Six tests fail only because the tracked mirrors are stale: parity.test.ts x3, orchestrator-template-commands, refresh-runtime-script and worktree-merge. That red suite blocks the @reviewer step.
>
> Please run this on the host, in the task worktree:
>
>     ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-374 refresh:runtime
>
> then:
>
>     ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-374 --filter maestro exec vitest run test/core/parity.test.ts
>
> and relay both outputs.
>
> It changes .claude/scripts/maestro-task-status.cjs, .claude/scripts/lib/maestro-epic.cjs, .claude/scripts/lib/maestro-stop-instructions.cjs, and the STEPS and PRINCIPLES regions of .claude/skills/maestro/SKILL.md.
>
> If it can't run: I wait. I won't start @reviewer while the suite is red.

Answer:

> ran. The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-374 refresh:runtime. The mirrors (.claude/scripts/maestro-task-status.cjs, lib/maestro-epic.cjs, lib/maestro-stop-instructions.cjs), .claude/skills/maestro/SKILL.md and the .claude/maestro.json runtimeVersion stamp changed. The manager then ran parity, orchestrator-template-commands, refresh-runtime-script and worktree-merge in your worktree: 4 files, 108 tests passed. Continue to @reviewer.
