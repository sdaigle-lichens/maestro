# Report r031: 363-the-managers-rail-and-manager-page-update-within-a-second-from-herdr-events-instead-of-a-5-second-poll.md

- Task: 363-the-managers-rail-and-manager-page-update-within-a-second-from-herdr-events-instead-of-a-5-second-poll.md
- Written: 2026-12-27T00:37:01.466Z
- From session: manager-sidebar-363

# 363 merge turn: full suite RED on 6204a58a

## What happened
- **Merge:** I merged cc747af77519aaeb19d683064ca10bae710f3712 into task-363. The merge commit is 6204a58a995b28b9b1bdb4a1525fe72582f43d90.
- **Conflicts:** two, both resolved by keeping both sides:
  - `apps/maestro/.claude/skills/managers-rail/SKILL.md`, in the file table. The rows now carry 363's herdr event subscription and the new `managers-live-updates.ts` row, plus 362's marked-question option parser in the `core/managers.ts` row.
  - `apps/maestro/src/renderer/src/routes/manager.$key.tsx`, in the header comment. It now names both the `managers:activity` reload (363) and the pick list (362).
  - `shared/ipc.ts` merged on its own.
- **`tested --base cc747af7`:** RED. 1 test failed out of 11794 (11758 passed, 13 expected fail, 22 skipped). The log is `.claude/logs/verify-20261227T003637.log`.

## The failure, caused by 363
`test/core/parity.test.ts` > generated bundle freshness (066) reports: "maestro-epic.cjs is stale — run pnpm refresh:runtime and commit the diff".

`plugins/maestro/scripts/lib/maestro-epic.cjs` bundles `src/core/herdr-client.ts`, which 363 changed. 363 therefore changes the plugin after all, and I wrongly treated it as app-only. The fix needs:
1. a rebuild of the plugin libs (`pnpm refresh:runtime`, which I must not run in the container; it also refreshes the `.claude/scripts` mirror, which the container cannot write);
2. a patch bump of `plugins/maestro/.claude-plugin/plugin.json` (the publishing rule);
3. a commit on task-363, then `tested` again.

A possible alternative: keep the event code out of the bundle by moving it from `herdr-client.ts` into its own module (for example `core/herdr-events.ts`). The libs would then rebuild unchanged and no plugin bump would be needed. That is a scope change, so it is your call.

I have fixed nothing, rerun nothing and approved nothing. Waiting for your routing.

Note: while checking the build script, I ran `node scripts/build-plugin-libs.mjs --help`, which ran the build itself and rewrote `maestro-epic.cjs` in the worktree. I restored it with `git restore`, so the worktree is clean at 6204a58a. Only that one bundle changed, which confirms 363 makes only `maestro-epic.cjs` stale.
