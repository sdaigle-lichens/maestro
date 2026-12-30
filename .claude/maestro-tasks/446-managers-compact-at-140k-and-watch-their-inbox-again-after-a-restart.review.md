# 446 manager review: direction brief (round 1)

## Goal
Managers compact at 140k (`--autocompact 140k` on every manager command) and get a session-start reminder to call `watch_epic`. The manager skill gets the epic-notes rule.

## Deviations
- None from the ticket's scope.
- Side effect: the builder ran `pnpm refresh:runtime` in the container, which a worker must not do. It failed with EBUSY renaming `.claude/settings.local.json`. Settings files are unchanged (git status is clean for them). The repo's `.claude/scripts` copies were refreshed. The host still needs to run `pnpm refresh:runtime` at the landing.

## Decisions
- One constant, `MANAGER_AUTOCOMPACT` in manager-channels.ts, feeds the open/resume command, the copied start command, herdr's stored resume command and the command the epic channel server prints. The channel flag stays last. Herdr still sends the command only when channels are on.
- The reminder lives in a new core module, `manager-watch-reminder.ts`, wired into the existing session-start hook (maestro-session-name). It fires on startup, resume and clear, never on compact. Manager epic lookup is by session id; the clear case falls back to the session name. It is text only and fails open.
- The epic-notes rule goes in references/reports.md. The "nothing recorded is deleted" rule is reworded to "history moves to EPIC-decisions.md".
- Unchanged: `channelLaunchPrefix` (generic channel sessions), worker commands, `autoCompactWindow`, settings. No new setting.

## Touches
Core: manager-channels.ts, epics.ts, manager-herdr-resume.ts, plugin-entries/maestro-epic.ts, new manager-watch-reminder.ts. Plugin: maestro-session-name.js, maestro-epic-channel.cjs, lib/*.cjs (regenerated), manager-maestro skill references opening.md, closed-manager.md and reports.md, plugin.json 0.16.188. Tests: managers, manager-channels-249(+qa), epic-overview-236, manager-herdr-resume-394, writing-style-415 (updated). Reminder tests come in the @test step.

## Sibling impact
Every manager relaunch command changes. Workers are unaffected. The plugin update is needed before the live check.

## Questions
- The clear case assumes Claude Code still sends `session_title` after `/clear`. This is not checked live: is that fallback acceptable, or should clear be dropped if the name is unavailable?

## Commit request (round 1)

Commit 69579e17 (base) + working tree, on branch task-446. Proposed message:

```
feat(manager): compact managers at 140k and remind them to watch their inbox (446)

- MANAGER_AUTOCOMPACT (--autocompact 140k) on every manager open, start and resume command, the herdr resume command and the epic channel server's printed command; channel flag stays last
- SessionStart reminder to call watch_epic for manager sessions on startup, resume and clear (exact single-epic session-name match); never on compact, text only, fails open
- manager skill: update or remove outdated epic notes; a merged task's notes move to EPIC-decisions.md
- tests, regenerated plugin libs, runtime refresh, concept skill docs; plugin 0.16.188
```

Files: 32 modified, 3 new (manager-watch-reminder.ts and two test files). This touches skills (the plugin's maestro-manager references and the concept skills under .claude/skills) and `.claude/maestro.json`/`.claude/agent-forks.json` (version stamps from the host's `pnpm refresh:runtime`).
Verified: `just affected-tests` on tree be3ef2bc, 2860 passed, 0 failed, 5 skipped. Typecheck, lint (secret scan and plugin version check included) and Prettier pass. Cold review and final review: SUCCESS. Full verification left to the landing.
Version rule: plugins/maestro bump (patch). Already 0.16.188 on the branch; the host re-checks it against the default branch in the merge turn.
Not checked live: /clear still sending session_title. Live check for the user after the plugin update: restart a manager from the app and confirm its command has `--autocompact 140k` and that it calls `watch_epic` unprompted. Also `/clear` a manager and confirm the reminder appears.
