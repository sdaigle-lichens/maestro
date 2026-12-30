# Report r411: 446-managers-compact-at-140k-and-watch-their-inbox-again-after-a-restart.md

- Task: 446-managers-compact-at-140k-and-watch-their-inbox-again-after-a-restart.md
- Written: 2026-12-30T16:55:10.431Z
- From session: token-saving-446

Outcome: done
Task: 446-managers-compact-at-140k-and-watch-their-inbox-again-after-a-restart.md
Commit: a06615745f0e5eff91861bc52ba80b513ed27e6a on task-446 (base 69579e171de0bade8dcef1952edc24cb4cecde39).
Ran on it: just affected-tests 2860 passed, 0 failed, 5 skipped (tree be3ef2bc = the committed content); just typecheck, just lint (secret scan + plugin version check), just check pass. Cold review round 2 SUCCESS; final review SUCCESS. Full verification left to the landing.
Delivered: MANAGER_AUTOCOMPACT (--autocompact 140k) on all manager open/start/resume commands, the herdr resume command (sent only with channels on, unchanged) and the epic channel server's printed command; channel flag last; workers/settings unchanged, no new setting. SessionStart watch_epic reminder (new core manager-watch-reminder.ts) on startup/resume/clear; clear uses an exact single-epic session-name match per m070; never on compact; text only, fails open. Epic-notes rule in maestro-manager references/reports.md, "nothing deleted" rule reworded. Libs rebuilt; runtime refreshed on host (q102); plugin 0.16.188; concept skills updated by scribe.
Version rule: plugins/maestro patch bump; re-check against the default branch in the merge turn.
Not checked live: /clear still sending session_title.
Live check for the user after the plugin update: restart a manager from the app; confirm its command has --autocompact 140k and it calls watch_epic unprompted; also /clear a manager and confirm the reminder appears.
Post-mortem: p178 (builder ran pnpm refresh:runtime in container), p179 (multi-epic ambiguity rule arrived after build; one cold-review loop).
Test gaps noted by @test: old-bundle fallback, settings-file bytes, plugin-copy stand-down.
