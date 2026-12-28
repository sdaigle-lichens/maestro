# Testing workers and landing

Tests are in `apps/maestro/test/core/`, named after the module and the task that added them
(`worker-prune-real-263.test.ts`, `merge-trust-288.test.ts`). Search by module name first: one module's
cases are often spread over several task numbers.

- Run one file: `pnpm --filter maestro exec vitest run test/core/<file>`.
- **No docker daemon is needed.** Pass a fake runner, as `worker-prune-real-263.test.ts` does. Make it
  return a failed query too: a failure must never read as "nothing there".
- **Git is real**, in a temporary repository. Cover a project below the git top whenever a path is judged.
- **Never touch the real home.** Set `MAESTRO_APPROVALS_DIR` and `MAESTRO_LAUNCHES_DIR`, and pin `HOME`
  with `pinnedEnv` (`test/helpers/env.ts`). `test/helpers/worker-epic-189.ts` sets up a whole worker and
  epic this way.
- Run plugin scripts with `runScript` (`test/helpers/run-script.ts`), not a Node process per call.
- A test that cannot run in Claude Code's sandbox or under its temp folder skips itself with `skipInSandbox` or `skipInClaudeTemp` (`test/helpers/sandbox-skip.ts`): one test at a time, its reason named, never a whole file. Its file joins `.claude/rules/sandbox-skipped-tests.md`.
- A new spawn in `src/core` fails `test/isolation.test.ts` until it is on the allow-list. Inject a runner
  instead when you can.
- For each gate, test the fact that can't be read, not only the wrong one.
