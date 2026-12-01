# Report r031: 206-the-worker-code-mode-cli-187-tests-pass-on-any-developer-machine-and-in-the-sandbox-so-the-full-suite-is-green-again.md

- Task: 206-the-worker-code-mode-cli-187-tests-pass-on-any-developer-machine-and-in-the-sandbox-so-the-full-suite-is-green-again.md
- Written: 2026-12-01T16:20:37.559Z
- From session: containerized-workers-206

# Task 206 report

**Outcome:** done. Commit `906142f` on `task-206` (rebased onto `main`).

**Verified:** `just verify` (lint, check, typecheck, test) is green on `906142f`: 239 of 239 files, 4742 tests passed, 14 expected fail, 5 skipped, 0 failed. Turbo replayed the test result from cache because the rebase only brought in epic bookkeeping files; the same suite ran green uncached on the pre-rebase working tree.

**Real cause of the 8 worker-code-mode-cli-187 failures:** the launcher runs `claude --version` to tag the image (`claudeVersion()` in `plugins/maestro/scripts/maestro-worker-runtime.cjs`) and exits 1 before reaching docker when `claude` is not on PATH. Task 201's explanation was correct. The test never stubbed `claude`; the sibling `worker-runtime-cli.test.ts` already does.

**Fix:** a `claude` stub in `beforeEach` of `worker-code-mode-cli-187.test.ts`, next to the `docker` stub. No launcher or plugin change: no plugin bump, no rebuilt libs, no `pnpm refresh:runtime`. No test deleted or skipped.

**landing-192 flake:** the 5s default test timeout under parallel load. Four overflow-file tests (2 in `landing-192-r7.test.ts`, 2 in `landing-192-review3.test.ts`) took 6 to 8s when the `landing-192*` files ran together and passed alone. Per the manager's addition (m020), each now has a 30000 ms per-test timeout with a comment pointing at task 200, which owns the global timeouts. `vitest.config.ts` is untouched.

**Findings:** the reviewer noted neither fix was shown failing before the change (the claude cause rests on source reading; the timeout cause was not reproduced pre-fix), and the 30s timeouts are local workarounds until task 200 lands.

**Suggested ticket changes:** none. Task 204 can rebase onto this branch's green suite after the merge.
