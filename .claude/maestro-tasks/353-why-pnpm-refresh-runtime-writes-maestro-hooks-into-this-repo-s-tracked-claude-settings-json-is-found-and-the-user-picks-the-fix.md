# Why pnpm refresh:runtime writes Maestro hooks into this repo's tracked .claude/settings.json is found, and the user picks the fix

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Run in a task worktree, pnpm refresh:runtime wrote all 29 Maestro hooks as project-local commands into the tracked .claude/settings.json, though this repo gets them from the enabled maestro plugin; workers had to leave the file out of their commits twice (task 348, questions q014 and q015; epic post-mortem p032). Step 1: confirm the cause and report it with evidence. Suspected, assumed and unverified: the installer's hook delivery is all-or-nothing on purpose (a published rule for end users), so when the installed plugin copy lacks a hook the branch registers (348 added one), every hook falls back to the project form; or a worktree's path does not match the project-scope install. Step 2: ask the user, through the epic's question flow, to choose between (a) keeping Maestro hook registrations out of this repo's settings.json during refresh:runtime, accepting that a hook new on a branch does not run here until the plugin is updated, and (b) keeping the write and documenting the exclusion for workers. Build only the chosen option. Under (a), only Maestro hook registrations are kept out: the installer's other edits to settings.json (permission rules, removal of retired hooks, migration to plugin hooks) still land. Keep the change project-side (the dev-only refresh script, its test, a doc line for (b)); the published installer and hook delivery are not changed. If the confirmed cause needs a plugin file, stop and ask the user instead of widening the scope.

## Acceptance criteria

- [ ] The done report names the confirmed cause with evidence
- [ ] The user's choice between (a) and (b) is recorded before anything is built, and only that option is built
- [ ] Under (a): a unit test (through the refresh script's injectable runner and hook delivery's env and home inputs) shows Maestro hook registrations kept out of settings.json while the installer's other settings.json edits still land; under (b): the exclusion is documented where workers read it
- [ ] No plugin file changes and no plugin.json bump; existing install tests stay green; a host check by the user is optional and reported in the done report

## Touched surfaces

- scripts/refresh-runtime.mjs and its test
- a doc line (option b only)
- parallel OK with 350 and with the guard-list task: project-side only, no plugin.json bump

## Blocked by

None — can start immediately
