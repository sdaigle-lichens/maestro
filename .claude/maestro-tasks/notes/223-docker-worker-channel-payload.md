# Task 223: cause and live check

## Cause (from the task 219 session log, session 5535aecd)
- Path: the absolute main-checkout lane, .claude/channels/<scope>/<receiver>/<sender>.N.md (task 163).
- Why the write was denied: by the permission/classifier layer, as the test agent reported. Not a Maestro hook: the channel guard only confines reviewer and refactor, and allows their own scope.
- Was the 197 rule loaded: cannot be determined from the logs. UNVERIFIED. The worktree settings.local.json copies keys from the main file when it is created.
- Why the 104 fallback still stopped: a file the orchestrator writes is unstamped. Only stamped current-run files counted as delivered, so handoff-issues kept printing NO PAYLOAD "resume this agent", and the post-mortem kept the stop-time missing_payload. Fixed by counting unstamped files newer than the warning (fallbackDeliveries) and by payloadDeliveredAfter in the post-mortem.
- Code Mode symptom: REPL_WRITE_WORDS matched prose and tools.Write, so a reviewer snippet that only ran tools.Bash checks was refused. Replaced for channel-only agents by confinedReplRefusal (read-only command allow-list).

## Fixture (NOT captured live)
A lane with an unstamped file written after a missing_payload stop, e.g. .claude/channels/<scope>/<receiver>/<sender>.1.md with no run_id line, mtime later than the recorded warning. Expected: handoff-issues prints "no problems recorded". With no file: it still prints NO PAYLOAD. This was reasoned from the code, not captured from a Docker worker.

## Known over-refusals (accepted, task 223)

The REPL read-only allowlist (`confinedReplRefusal`) refuses these realistic read-only commands by design. The guard stays default-deny; no production change is planned for them. Each one is pinned as still refused in `apps/maestro/test/core/channel-only-repl-223-round7-sweep2.test.ts`.

- `git describe --tags --always`
- `whoami`
- `node --version`
- `pnpm --version`
- `pnpm list --depth 0`
- `pnpm --filter maestro list`
- `pnpm exec tsc --version`
- `pnpm exec eslint --version`
- `pnpm exec prettier --version`
- `just --show test`
- `sed -n /confinedReplRefusal/p apps/maestro/src/core/repl-code.ts`
- `ls -l --all apps/maestro`
- `find apps/maestro/src -type f -mtime -1`

A confined agent (reviewer, refactor) that hits one of these uses Read, Grep or Glob for the same information, or ends blocked and reports the gap in its final message.

## Host steps for a live check
1. Run `! pnpm refresh:runtime`, then the parity test.
2. Start a Docker worker on a task whose workflow has a reviewer step.
3. Check the reviewer ran its checks in Code Mode (the session log shows REPL calls, not refusals) and wrote its channel file.
4. If a channel write is denied, check that the orchestrator writes the file and that `node .claude/scripts/maestro-task-status.cjs handoff-issues` prints no problems, and /maestro-post-mortem shows no judged missing_payload.
5. Check whether Edit(//<main>/.claude/channels/**) is in the worker's settings.local.json inside the container.
