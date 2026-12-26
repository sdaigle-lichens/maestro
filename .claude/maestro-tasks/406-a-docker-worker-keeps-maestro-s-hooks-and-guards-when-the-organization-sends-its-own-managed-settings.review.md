# Direction brief: task 406, round 1

## Goal

A Docker worker keeps Maestro's hooks and protections when the organization sends its own managed settings, and a worker whose hooks do not run says so and stops.

## Deviations

- **Stricter commit stop.** The ticket asks for a very recent tool-call line. The check also needs this container's own start mark, and the line must be newer than it, so a line left by an earlier container of the same session does not pass. An unrecognized stop name needs the same proof.
- `managed-copy-owns-guard-321.test.ts` is deleted: it tested only the removed stand-down function. The three stand-down cases in `guard-once-321.test.ts` now expect a denial.

## Decisions

- **Registration: both places**, the mounted managed file and `--settings`, with identical command strings from one function. The Docker probe (Claude Code 2.1.358, mock API, logged out) showed an identical command runs once.
- `--settings` says `disableAllHooks: false`. In the probe, writing `true` mid-session did not stop the hooks; with nothing said in `--settings`, it did.
- A tool-call line counts for 120 seconds. The start step waits up to 3 seconds for the mark.
- The proof detects hooks that do not run. It does not stop a session that forges the files, which it can write.
- On the host both checks return before reading anything.

## Touches

- App core: `worker-runtime.ts`, `worker-hook-proof.ts` (new), `hook-arbitration.ts`, `session-heartbeat.ts`, `session-paths.ts`, `worker-herdr-relay.ts`, `plugin-entries/maestro-session.ts`
- Plugin scripts: the approval, secret and channel-write guards, `maestro-session-heartbeat.js`, `maestro-step1-gates.cjs`, `maestro-epic.cjs`; two rebuilt libs; version 0.16.156
- `guarded-files.txt`, the probe note, and tests. Skill texts are still to come (scribe).

## Sibling impact

- **401 and 402** hold the older start-step and approval scripts in their worktrees. After a relaunch they get the hooks, but not the two new checks until their branches take in this change. The manual checks in the rollout are the only proof until then.
- Both also change `plugin.json` and `maestro-session.cjs`: expect conflicts, a new version number and a lib rebuild.
- The worker image tag changes with the plugin version, so the image must be rebuilt.

## Questions

1. Is the stricter commit stop acceptable?
2. Not observable logged out: real remote managed settings, and an organization sending `allowManagedHooksOnly`. Is leaving both to the rollout check on 401 and 402 acceptable?
