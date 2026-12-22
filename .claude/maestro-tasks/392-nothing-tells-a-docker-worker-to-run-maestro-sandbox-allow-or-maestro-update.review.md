## Goal
Inside a Docker worker (MAESTRO_WORKER_RUNTIME=docker), no output tells the worker to run maestro-sandbox-allow or /maestro-update. A host-only step is printed as a host `! ` line with the host path. Host workers keep today's text.

## Deviations
- protected-plugin.ts and plugin-entries/*.ts are not touched (the task listed them as candidates). Neither holds this advice, so no lib rebuild is needed.
- New tests are not written yet: @test writes them next (backend handed off PARTIAL for that reason).

## Decisions
- p094 source: maestro-step0.js (update branch) printing INSTRUCTIONS.update from maestro-check-runtime.cjs, because the plugin version in the container differs from the project's runtimeVersion.
- p083 source: the dry-run applyCommand from maestro-sandbox-allow.cjs main(), relayed as a `!` line by the maestro-update SKILL.md step 1.
- In a container, maestro-check-runtime.cjs uses instructionsFor(projectDir, env) and hostCheckLine, which prints `! node <main checkout>/.claude/scripts/maestro-check-runtime.cjs <main checkout>`. With no usable host path, it names the main-checkout folder and prints no `!` line.
- In a container, maestro-sandbox-allow.cjs is a no-op that writes nothing. It reports containerWorker:true, sandboxEnabled:false, upToDate:true and no commands (with or without --apply).
- Other scripts that name these commands (maestro-worker-runtime.cjs, maestro-task-status.cjs, maestro-agent-forks.cjs, gates, team-meeting) are unchanged: they were not the p083 or p094 sources.

## Touches
plugins/maestro/scripts/maestro-check-runtime.cjs, maestro-step0.js, maestro-sandbox-allow.cjs (guarded).

## Sibling impact
- Containers run the main checkout's .claude/scripts/maestro-step0.cjs, so the fix reaches them only after `pnpm refresh:runtime` on the host. The plugin.json patch bump is also left to whoever merges.
- parity.test.ts stays red on those two mirrors until then.

## Questions
- Is it right to leave the other /maestro-update mentions (maestro-agent-forks.cjs, gates, team-meeting) unchanged in containers? The task's criterion reads "no output", but the backend scoped the change to the p083 and p094 sources.
