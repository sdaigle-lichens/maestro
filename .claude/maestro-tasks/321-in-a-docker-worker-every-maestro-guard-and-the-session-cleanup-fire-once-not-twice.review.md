# Task 321 — manager review brief (round 1)

## Goal

In a Docker worker, the approval, channel-write and secret guards and the session cleanup each fire once per event, not twice; host sessions keep one firing; guards stay fail-closed.

Confirmed cause: none of the four asked which copy owns the event. The three guards were deliberately marked "EXEMPT" from projectOwnsHook/containerRunsProjectHooks (tasks 122, 194, 233), and maestro-session-cleanup.sh simply never called them. In a worker the image's plugin hooks.json runs the .js/.sh copies and the managed settings run the .cjs copies by absolute path, so each fired twice.

## Deviations

- Host sessions with an old-form project install AND the plugin still run the three guards twice. This is deliberate (122/194/233 reasoning: on the host the project copy is session-writable, so the plugin copy must never defer to it). Plugin-only and project-only installs were already single-firing and stay so. The ticket's "host keeps exactly one firing" is met for plugin-only and project-local-only; the mixed host layout keeps its existing double firing on purpose.

## Decisions

- New fail-closed helper `managedCopyOwnsGuard`: a plugin guard stands down only in a Docker worker (MAESTRO_WORKER_HOOKS=project and MAESTRO_WORKER_RUNTIME=docker) when the fixed managed-settings file parses and registers exactly the .cjs twin for this event with a matcher covering the tool, and the twin and its libs are readable. Anything else: the guard runs (may double-fire in a doubtful case, never zero).
- Managed-settings path has no environment override (a worker can't redirect it); tests pass the path as a function parameter.
- Session cleanup .sh uses the ordinary projectOwnsHook, like every other hook.
- Plugin version patch-bumped 0.16.94 -> 0.16.95.

## Touches

- apps/maestro/src/core/hook-arbitration.ts, plugin-entries/maestro-session.ts, worker-runtime.ts
- regenerated plugins/maestro/scripts/lib/maestro-session.cjs, maestro-worker-runtime.cjs
- plugins/maestro/scripts/maestro-approval-guard.js, maestro-channel-write-guard.js, maestro-secret-guard.js, maestro-session-cleanup.sh
- plugins/maestro/.claude-plugin/plugin.json
- test helper test/helpers/plugin-only-hook.ts; four test fixtures (no assertion changed)

## Sibling impact

- Parallel with 319 and 320: whichever merges second re-bumps the plugin version and rebuilds libs (as the ticket says).
- Host must run `pnpm refresh:runtime` for the .claude/scripts mirrors before parity is green.

## Questions

- Is keeping the host mixed-install (old project copy + plugin) double firing of the three guards acceptable, given the security reasoning, or does the ticket want that fixed too?
