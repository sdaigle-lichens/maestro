# Task 206 — direction brief (manager review)

## Goal

Make the 8 failing tests in `worker-code-mode-cli-187.test.ts` pass without a real `claude`, docker, login or `~/.claude`, and diagnose the `landing-192` flake.

## Deviations

None from the ticket. No test deleted or skipped. The launcher and plugin are untouched, so there is no plugin version bump, no rebuilt libs and no `pnpm refresh:runtime`.

## Decisions

- Real cause: the launcher runs `claude --version` to tag the image and exits 1 ("cannot read the Claude Code version") before reaching docker. `claude` is not on PATH in the sandbox, so task 201's explanation was right. The test never stubbed `claude`.
- Fix: a `claude` stub in `beforeEach`, next to the existing `docker` stub, printing `2.1.322 (Claude Code)`. This mirrors `worker-runtime-cli.test.ts`, which already stubs it.
- landing-192 flake: the 5s default test timeout under parallel load. Four overflow-file tests timed out (6 to 8s each) when the `landing-192*` files ran together, and the same files passed 14/14 alone. Not changed here: `vitest.config.ts` belongs to task 200. Those 4 stay red under load until task 200 lands.

## Touches

- `apps/maestro/test/core/worker-code-mode-cli-187.test.ts` (one stub added in `beforeEach`)

## Sibling impact

- Task 204 (paused, waits on this) can rebase onto this change. The suite will still show the landing-192 timeouts under load until task 200 lands.
- No plugin change, so there is no `plugin.json` conflict with 204.

## Questions

None.
