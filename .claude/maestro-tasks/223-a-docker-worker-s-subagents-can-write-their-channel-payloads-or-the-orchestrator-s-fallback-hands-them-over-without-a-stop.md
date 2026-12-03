# A Docker worker's subagents can write their channel payloads, or the orchestrator's fallback hands them over without a stop

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

In the task 219 Docker worker (worktree maestro-task-219, session 5535aecd) the test subagent and three backend runs ended HANDOFF: success but left no payload file in the main checkout's channel lane (.claude/channels/task-219/<receiver>/<sender>.1.md). The test agent reported that the auto-mode classifier denied the write to the main checkout. The orchestrator then wrote the files itself; the post-mortem digest judged each run missing_payload. Earlier decisions stay as they are: task 163 deliberately shows worktree agents the absolute main-checkout channel path (a worktree-relative lane was invisible to the orchestrator and had to be copied by hand), and task 197 added the rule Edit(//<main checkout>/.claude/channels/**) in the gitignored settings.local.json. For the 219 worker that rule is present in the worktree's settings.local.json and the container launcher's settings filter keeps it, yet the write was still denied. First establish the cause in a real Docker worker: whether the rule is applied in the container session, whether the permission mode or the read-only mounts of .claude settings change how it is read, whether the classifier decides before the rule, or whether the agents tried a different path than the one shown (assumed, unverified: that the denied path was the absolute main-checkout lane; the test agent's own message names the main checkout but the exact path was not recorded). Then fix it: either make the write work in a container worker, or make the task 104 fallback (the orchestrator writes the missing file from the agent's final message) automatic and quiet for a worker so no stop and no manual resume happens, whichever the cause calls for. Do not move worktree channel lanes back into the worktree. Includes code, tests for the container case, regenerated plugin libs and their mirrors, a patch version bump, and the channels concept-skill notes (channels.md) updated to the cause found, including messages in source code if a message changes.

Also in scope, a second symptom of the same family (seen live with workers 220 and 214, Code Mode on): a channel-only agent (reviewer, refactor) cannot run its checks. In Code Mode its only tools are REPL and Poll, and the channel write guard (apps/maestro/src/core/channel-write-guard.ts, with REPL_WRITE_WORDS and replCannotBeJudged in repl-code.ts) refuses any REPL snippet that matches words such as Write, exec, spawn, cp, mv or rm. So the reviewer cannot start vitest, lint or just verify, and cannot write its channel file through a snippet that names Write. Seen: the 220 reviewer saw every shell call refused ("file writes are confined"), including a retry through tools.Bash, wrote no channel file and still returned SUCCESS "on a static review only"; the 214 reviewer hit the same refusal and returned blocked; the 219 reviewer wrote its channel file with a Write call and passed, so the cause of the difference between runs is not established (assumed, unverified: that it depends on how each snippet is phrased). Fix so that a channel-only agent in Code Mode can run read-only checks (test, lint, typecheck, read-only git) and write its own channel file, without loosening the guard for any other write or process (a confined agent still cannot write or run anything that changes files outside its channel lane). Also: a reviewer that could not run the checks its workflow requires must not end SUCCESS; it ends blocked (or says plainly in its handoff that the verdict is unchecked and the orchestrator flags it). Update the reviewer agent text and the injected guidance accordingly, with tests for the snippet cases (the same intent phrased with and without the matched words, an inner Write call, a test run, a file-changing command that must stay refused). Touched surfaces add apps/maestro/src/core/channel-write-guard.ts, repl-code.ts, plugins/maestro/agents/reviewer.md and their plugin-entries bundles.

## Acceptance criteria

- [ ] A channel-only agent (reviewer, refactor) in Code Mode can run read-only checks (tests, lint, typecheck, read-only git) and write its own channel file; any other write or file-changing command stays refused, with tests for both
- [ ] A reviewer that could not run the checks its workflow requires does not end SUCCESS (it ends blocked, or the unchecked verdict is flagged); the 220 case (SUCCESS on a static review only) is covered by a test or a documented rule in the reviewer text
- [ ] The cause is stated in the task notes: which exact path the subagent wrote, whether the 197 allow rule was loaded in the container session, and why the write was denied or why the 104 fallback still stopped the orchestrator
- [ ] The result is checked in a real Docker worker (live), not only with hand-built fixtures; a fixture, if used, is labelled as not captured live
- [ ] In a Docker worker with a task worktree, a subagent's channel payload ends in the main checkout's lane with no manual step by the user or the orchestrator, or the orchestrator's fallback delivers it without stopping the run
- [ ] A missing_payload judgement no longer fires for a payload the fallback delivered, and still fires when nothing was delivered
- [ ] Worktree channel paths stay absolute main-checkout paths (task 163) and host-worker behaviour and existing channel tests are unchanged
- [ ] Tests cover the container case; the full suite is green on the host; the plugin version is patch-bumped, libs regenerated, pnpm refresh:runtime mirrors current and the parity test passes
- [ ] The channels concept-skill notes match the cause and the fix

## Touched surfaces

- plugins/maestro/scripts/maestro-channel-write-guard.js, maestro-inject-agent-context.js and the handoff-channel logic in apps/maestro/src/core (plugin-entries)
- apps/maestro/src/core/worker-runtime.ts (settings filter and mounts, only if the cause is there)
- plugins/maestro/.claude-plugin/plugin.json (version, patch bump, shared)
- plugins/maestro/scripts/lib/*.cjs (generated) and the .claude/scripts mirrors (shared)
- .claude/skills/maestro-architecture/sub-concepts/channels.md
- Overlap with tasks 218, 220 and 222 on the plugin version and generated libs: parallel OK, merge order 218, then 222, then this task unless it lands first; whoever merges second rebases, rebuilds the libs and takes the next patch version

## Blocked by

None — can start immediately
