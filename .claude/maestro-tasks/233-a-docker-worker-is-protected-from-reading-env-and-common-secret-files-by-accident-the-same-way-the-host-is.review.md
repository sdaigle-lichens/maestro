# Review 233 (manager direction brief, round 1)

## Goal
A Docker worker cannot read .env and common secret files by accident: deny rules in the image's managed settings plus a docker-only PreToolUse guard hook.

## Deviations
- Managed-settings deny rules list .env and the common .env.<name> variants (local, development, dev, production, prod, staging, stage, test, ci, *.local) instead of a blanket .env*, because a deny rule beats an allow rule and has no negation, so .env* would also block .env.example. The hook covers any other .env.<name> using the full allow/deny matrix.
- Criterion 1 (were .env reads refused before the change) is NOT verified: no .env may be created in the container, so it stays a host live check after the image rebuild.
- The tests were written by @test outside the Backend workflow's edges (the user chose that after the backend could not write them).

## Decisions
- Hook refuses any Bash, Monitor or REPL command that NAMES a secret file, so loader arguments that name the file (node --env-file=.env, DOTENV_CONFIG_PATH=.env) are refused. dotenv/config, dotenv-cli without a path and test runners that load .env themselves still run. The spec text says "refuses a command naming those files"; the guard keeps that. Tell me if you want loader flags exempt instead.
- Known limits stated for the docs: a harmless command that names .env is refused, a filename built at run time gets through, Grep is not covered.

## Touches
- apps/maestro/src/core/worker-runtime.ts (managedSettingsJson, secretFileDenyRules)
- apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts, hook-registrations.ts, install.ts
- plugins/maestro/scripts/maestro-secret-guard.js (new), maestro-install.js, hooks/hooks.json, plugin.json 0.16.17
- generated libs maestro-epic.cjs, maestro-worker-runtime.cjs
- apps/maestro/test/core/secret-guard-233.test.ts (new, 71 tests passing)

## Sibling impact
Parallel tickets 231 (approval guard in Docker) and the guard-design skill touch the same hook registration area: whoever merges second rebases, takes the next patch version, rebuilds libs and re-runs refresh:runtime.

## Questions
- Loader flags that name .env: refused (current) or exempt?
- Possible gap in 231: a REPL script was refused by the Maestro approval guard in this container ("writes a file or starts a process using a path, program or command built at run time"), then the auto-mode classifier denied a follow-up. The first message came from the approval guard's text check, not code mode's REPL rule; the Agent-dispatching REPL script using string interpolation hit the same check. Text checks should be off here per 231.
