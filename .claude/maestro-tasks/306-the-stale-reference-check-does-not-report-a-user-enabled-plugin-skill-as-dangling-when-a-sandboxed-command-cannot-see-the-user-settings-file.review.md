# 306 — manager review (direction brief, round 1)

## Goal

Stop the stale-reference check from reporting user-enabled plugin skills as dangling when a sandboxed
command cannot see `~/.claude/settings.json`; report them as `unconfirmed` with a `!` re-check command.

## Deviations

- Detection uses BOTH signals together: `SANDBOX_RUNTIME=1` AND the plugin recorded at `"scope": "user"`
  in `~/.claude/plugins/installed_plugins.json`. Env var alone would move a plugin with no install record
  to `unconfirmed` (criteria say it stays dangling); install record alone would change non-sandboxed
  behaviour. Evidence: sandboxed command prints `SANDBOX_RUNTIME=1`; the user's `! env | grep SANDBOX_RUNTIME`
  printed nothing.
- The reader never read a user-scope `settings.local.json`, so that criterion does not apply.
- `unconfirmedNote` now names only the unreadable files that actually leave a reference open (small
  wording change also affecting the EPERM case).

## Decisions

- Fix lives in the shared TS reader (`skill-availability.ts`): new `isSandboxed(env)`, `UnreadableFile.hidden`,
  `SkillSources.userScopePlugins`, optional `sandboxed` params, `findStaleSkillRefs(..., { sandboxed, recheckCommand })`.
- `maestro-stale-refs.cjs` passes its own re-run command as the recheck command; the lib default is `! cat "<file>"`.
- Installers' strict seeding (`seedSkillsFor`/`firstAvailableSkill`) is unchanged; `whyUnavailable` treats the
  hidden case as "cannot confirm" (which also fixes pr landing's `pr_skill` check).

## Touches

- apps/maestro/src/core/skill-availability.ts
- plugins/maestro/scripts/lib/maestro-skill-availability.cjs (regenerated)
- plugins/maestro/scripts/maestro-stale-refs.cjs (header + recheck command)
- plugins/maestro/skills/maestro-update/SKILL.md (step 5)
- plugins/maestro/.claude-plugin/plugin.json (0.16.68 -> 0.16.69)
- tests: new stale-refs-sandbox-306.test.ts; stale-refs-unreadable-226.test.ts; test/helpers/env.ts (pinnedEnv drops SANDBOX_RUNTIME)

## Sibling impact

- plugin.json version is shared with every plugin task (task-308 worktree is live): whoever merges later rebases.
- `.claude/scripts` mirrors need `! pnpm --dir /home/superadmin/gits/maestro-task-306 refresh:runtime` before the parity test.
- Follow-ups (not fixed, they don't use the shared reader): `maestro-sandbox-allow.cjs` effectiveBool;
  `maestro-task-status.cjs` workerWritableRoots user settings read (most important: a safety check can pass
  when it should not); worker-runtime `gatherImageSpec` user-enabled plugins.

## Questions

- OK to queue the three follow-ups as separate tickets in this epic?
  (Answered in m009: name them in the done report; the manager asks the user.)

## Commit request (on top of 28abe222, branch task-306)

Steps done: @backend, manager review (m009 on-track), @test (PASS), @reviewer (SUCCESS), @scribe.

Verified on the uncommitted tree: `just typecheck` ok; vitest on sandbox-306, unreadable-226, parity,
stale-refs-script, skill-ref-report, skill-availability, run-script: 187 passed (306 + 226 also pass
with SANDBOX_RUNTIME cleared); lint-file and prettier clean; real sandboxed run on code-graph gives
`dangling: []`. Full verification left to the landing.

Files staged by path (12): .claude/maestro.json, .claude/scripts/lib/maestro-skill-availability.cjs,
.claude/skills/maestro-architecture/SKILL.md, apps/maestro/src/core/skill-availability.ts,
apps/maestro/test/core/stale-refs-sandbox-306.test.ts (new), apps/maestro/test/core/stale-refs-unreadable-226.test.ts,
apps/maestro/test/helpers/env.ts, plugins/maestro/.claude-plugin/plugin.json,
plugins/maestro/scripts/lib/maestro-skill-availability.cjs, plugins/maestro/scripts/maestro-stale-refs.cjs,
plugins/maestro/skills/maestro-update/SKILL.md, scribe-output/maestro-architecture.ast.json

Proposed message:

    fix(maestro): stale-refs check reports a sandbox-hidden user settings file as unconfirmed (306)

    Inside the Linux sandbox ~/.claude/settings.json looks missing, so user-enabled plugin skills
    were reported dangling (plugin-not-enabled). The shared reader now treats a missing user
    settings file as hidden when SANDBOX_RUNTIME=1 and the plugin has a user-scope install record:
    those skills go to unconfirmed with a `!` re-check command. Outside the sandbox, missing keeps
    today's behaviour. Bumps the maestro plugin to 0.16.69.

## Merge request (task-306 at f237c732 into main)

Committed after approval r023, then rebased onto main 95587cf9 with these user-approved conflict
resolutions: plugin.json and maestro.json `runtimeVersion` set to 0.16.71 (main was at 0.16.70);
`scribe-output/maestro-architecture.ast.json` regenerated with `code-graph extract --all`. The commit
message still says 0.16.69, which is now out of date.

Verified: `tested --base 95587cf9` ran `pnpm verify` on f237c732 and recorded it GREEN. Full
verification green on it.

Merge plan (`merge-plan`, READY):
- main is 6 commits ahead of the branch; the merge is clean (no conflicts).
- Bookkeeping files the merge commits on its own: the epic's EPIC.md, inbox r024 and state.json,
  and .claude/maestro-tasks/status.json.
- Step 1, the merge itself (SANDBOX-BLOCKED, so the user runs it with `!`):
  `CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge 306-the-stale-reference-check-does-not-report-a-user-enabled-plugin-skill-as-dangling-when-a-sandboxed-command-cannot-see-the-user-settings-file.md`
- It merges with --no-ff, removes the worktree and the branch, and runs the verification again,
  because main moved since the recorded run.
