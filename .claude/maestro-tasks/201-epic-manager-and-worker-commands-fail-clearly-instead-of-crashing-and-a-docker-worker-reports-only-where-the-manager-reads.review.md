# Review 201: direction brief (round 1)

## Goal

Fix the four manager/worker command snags plus the `CODE_GRAPH_AUTO_UPDATE=0` worker-launch direction.

## Deviations

- **Cause of the `sender?.trim` crash is not the option parser.** `approval-request` passed `ownName()` (a `{name, role}` object) as the sender. Fixed at the caller (`preferOwn(flags.from)`, then the claim's session name, else refuse naming `--from`), and `epics.ts` now treats a non-string sender as not passed. This matches your reply (fix the type, not the design).
- **Behaviour change:** `approval-request` with no resolvable name now refuses instead of writing an unnamed report. Two existing 194 tests got `--from` added. If unnamed reports should stay legal, drop the refusal; the type fix alone stops the crash.
- The orchestrator template already had the container worker wording, so it is unchanged.

## Decisions

- Item 4: `add-worker` keeps the typed name when the stored or claim name is only generated (`maestro-<id8>`, `maestro-mgr-<id8>`); a custom stored name still wins. `show` prints a name-mismatch line.
- Item 5: host launch command is prefixed `CODE_GRAPH_AUTO_UPDATE=0`; Docker gets `-e CODE_GRAPH_AUTO_UPDATE=0` (fresh, resume, Code Mode). **It overrides a user's own setting for workers only**; main-checkout sessions are untouched.

## Touches

- `apps/maestro/src/core/epics.ts`, `landing-guards.ts`, `worker-runtime.ts`
- `plugins/maestro/scripts/maestro-epic.cjs`, generated libs, `plugins/maestro/skills/maestro-manager/SKILL.md`, `plugin.json` (0.15.33)
- New tests: `epic-sender-201`, `landing-guards-201`, `worker-auto-update-env-201`; edited expectations in `session-name-hook`, `epics-cli`, `worker-model`, `worker-runtime`, and the two `approvals-in-manager-*-194` tests.

## Sibling impact

- Tasks 200 and the hooks task share `epics.ts`, `landing-guards.ts`, libs, `plugin.json`, manager SKILL.md; per the merge order this task merges first and 200 rebases onto it.
- `.claude/scripts` mirrors are stale until the user runs `! pnpm refresh:runtime` (parity tests fail until then).

## Questions

- Keep the strict refusal for a nameless `approval-request`, or restore unnamed reports?
