# Report r260: 321-in-a-docker-worker-every-maestro-guard-and-the-session-cleanup-fire-once-not-twice.md

- Task: 321-in-a-docker-worker-every-maestro-guard-and-the-session-cleanup-fire-once-not-twice.md
- Written: 2026-12-17T01:54:41.622Z
- From session: containerized-workers-321

# Done report — 321 (Docker worker: guards and session cleanup fire once)

## Outcome

Done on branch task-321, commit b3b0c453 (base b2b4cc43). Not merged yet: needs the merge turn (main is at f8746e4c, plugin 0.16.96; this branch re-bumps to 0.16.97 in that turn).

## Confirmed cause

None of the four asked which copy owns the event. The approval, channel-write and secret guards were deliberately marked "EXEMPT" from projectOwnsHook / containerRunsProjectHooks (tasks 122, 194, 233), and maestro-session-cleanup.sh never called them. In a Docker worker the image's plugin hooks.json runs the .js/.sh copies while the managed settings (containerProjectHooks from HOOK_REGISTRATIONS) run the .cjs copies by absolute path from the read-only .claude/scripts, so each of the four fired twice; every other hook's plugin copy stood down on MAESTRO_WORKER_HOOKS=project.

## Fix

- Guards: new fail-closed managedCopyOwnsGuard (apps/maestro/src/core/hook-arbitration.ts, re-exported by plugin-entries/maestro-session.ts). The plugin copy stands down only in a Docker worker, and only when the fixed managed settings file parses and registers exactly the runnable .cjs twin for this event with a matcher covering the tool, and the twin and its libs are readable. Any error: the guard runs (never zero firings). No env override for the managed-settings path.
- Session cleanup .sh calls projectOwnsHook(..., "SessionEnd") like every other hook.
- Plugin 0.16.95 on the branch; libs regenerated; .claude/scripts mirrors refreshed by the host (`pnpm refresh:runtime`).
- Concept skills updated: updating-maestro, maestro-architecture (hooks), installing-maestro (hook-arbitration), guard-design.

## Verified

- Commit b3b0c453.
- `pnpm --filter maestro typecheck`: exit 0.
- 13 affected test files, 683 tests passed (no assertion loosened; four fixtures only add a setup call).
- New: guard-once-321.test.ts (Docker once per hook for all four; host plugin-only and project-local once; fail-closed on missing/unparseable managed file and missing twin) and managed-copy-owns-guard-321.test.ts (25 in-process cases).
- After the host refresh: parity.test.ts + the two new files, 80/80 passed.
- Full verification left to the landing (the `tested` run in the merge turn).

## Known limits / open

- Host session with BOTH an old project-local copy and the plugin still runs the three guards twice — deliberate (122/194/233), accepted by the manager in m070.
- Host check "a real Docker worker session's log shows each of the four firing once" is NOT done yet: it needs plugin 0.16.97 installed and the worker image rebuilt after the merge.
- Concept-skill graph enrichment not run (skills stamp hit the sandbox; metadata applied by Edit).

## Post-mortem

Clean session; nothing recorded.

## Suggested ticket changes

None.
