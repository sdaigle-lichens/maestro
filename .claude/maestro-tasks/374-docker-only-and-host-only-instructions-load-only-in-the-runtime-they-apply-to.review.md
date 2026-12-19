# 374 direction brief (round 1)

## Goal
Docker-only and host-only instructions load only in the runtime they apply to: orchestrator, maestro-manager and land-the-task.

## Deviations
- The orchestrator's runtime text is printed by a new stateless `maestro-task-status.cjs runtime <worker|merge>` subcommand in the existing maestro-stop-instructions bundle, not a separate script, so there is no new install asset and no new `!` line.
- land-the-task-with-pr/SKILL.md also edited: it pointed at the moved container table.

## Decisions
- Orchestrator: Step 2.3 always runs `runtime worker`. It prints the Docker paragraphs (container rules, questions-to-manager, Step 6 "send nothing", the Docker PRINCIPLES bullet) only when MAESTRO_WORKER_RUNTIME=docker, and the host branch-ref/advance-branch paragraph only otherwise. Step 8 runs `runtime merge` first.
- maestro-manager: the Docker-worker handling (replying, resuming, docker merge and merge turn, close and prune, conversation folder, covered questions) moved to references/containerized-worker.md, and the launch paragraph to docker-workers.md. The read trigger is each worker's runtime recorded at launch. `show` prints `worker runtime: docker|host|not recorded` per active worker, and `reports` prints a Docker pointer only under entries whose worker was recorded docker. Neither reads maestro.json worker_runtime.
- land-the-task: step 0's container table, step 5's host-refresh paragraph and the Docker merge turn moved to references/containerized-worker.md (read at step 0 when the runtime is docker). The host merge turn moved to references/host-merge-turn.md.
- Bytes before → after: orchestrator template 31,303 → 26,099; manager SKILL.md 79,541 → 66,463; land-the-task 24,973 → 19,743.

## Touches
plugins/maestro/templates/maestro/SKILL.md; plugins/maestro/skills/maestro-manager/SKILL.md and references/{containerized-worker,docker-workers}.md; plugins/maestro/skills/land-the-task/SKILL.md and references/{containerized-worker,host-merge-turn}.md; land-the-task-with-pr/SKILL.md; apps/maestro/src/core plugin-entries (stop-instructions, epic show/reports) → libs maestro-epic.cjs and maestro-stop-instructions.cjs; wording pins in 10 test files and test/helpers/stop-text.ts; plugin.json → 0.16.141.

## Sibling impact
- Shares maestro-manager SKILL.md with 378, which has already merged: this branch carries 378's wording.
- `pnpm refresh:runtime` must run on the host (the .claude/scripts mirrors and the rendered orchestrator's STEPS and PRINCIPLES). Six parity and rendered-orchestrator tests fail until it does.

## Questions
- Is a `maestro-task-status.cjs runtime` subcommand acceptable as the "project-copy command in .claude/scripts", rather than a separate script?

## Commit request (landing)

Commit on task-374 (worktree /Users/samueldaigle/Documents/gits/maestro-task-374), base 2453f86387ac32a6ad708bbc10d2340df9022a43. All 43 changed and new files belong to the task: skills/template/references, src/core + plugin-entries, regenerated libs and mirrors from the host refresh, the maestro.json runtimeVersion stamp, tests, dev docs and scribe-output.

Verified: type check passed. Affected tests pass: 12 files, 273 passed and 1 skipped, including parity, after the round-2 review. The four refresh-dependent tests pass 108/108 after the host refresh. The full verification is left to the landing.

The change touches skills (plugins/maestro/skills/*, .claude/skills/*), so this commit needs the user's approval.

Proposed message:

```
feat(maestro): load Docker-only and host-only instructions only in their runtime (374)

- orchestrator: new `maestro-task-status.cjs runtime <worker|merge>` prints the
  container or host paragraphs by MAESTRO_WORKER_RUNTIME; Step 2.3 and Step 8 call it
- maestro-manager: Docker-worker handling moved to references/containerized-worker.md,
  read per worker by the runtime recorded at launch; show/reports print it per worker
- land-the-task: Docker passages to references/containerized-worker.md, host merge
  turn to references/host-merge-turn.md
- tests for the runtime subcommand and the per-worker runtime lines; wording pins moved
- plugin 0.16.141; libs and .claude/scripts mirrors refreshed; dev docs updated

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
