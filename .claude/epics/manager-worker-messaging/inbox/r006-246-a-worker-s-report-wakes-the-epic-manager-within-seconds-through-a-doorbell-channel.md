# Report r006: 246-a-worker-s-report-wakes-the-epic-manager-within-seconds-through-a-doorbell-channel.md

- Task: 246-a-worker-s-report-wakes-the-epic-manager-within-seconds-through-a-doorbell-channel.md
- Written: 2026-12-05T22:18:16.634Z
- From session: manager-worker-messaging-246

Outcome: task 246 done, committed on task-246 as 2337514f951161d464b69cec3657ec6dc5e65128 (2337514).
Verified: the committed tree is the one @test verified on the last round: full suite green (just test: 292 files, 5865 passed, 0 failed, 14 expected fail, 6 skipped), just lint, check and typecheck exit 0, parity 44/44, both doorbell test files green also with MAESTRO_WORKER_RUNTIME=docker set outside. Worktree clean after commit: true.
Built: stdio channel server plugins/maestro/scripts/maestro-epic-channel.cjs (server epic, tool watch_epic, claude/channel only, never permission-relay), plugins/maestro/.mcp.json, newInboxViews/waitingInboxViews in epics.ts, manager skill section 'The doorbell channel' (watch fallback kept), plugin 0.16.18 -> 0.16.19 (patch), five developer skills updated.
Findings: (1) test found the ps-only flag probe reported UNKNOWN on a host without ps; fixed with a /proc/<ppid>/cmdline-first parentCommand(). (2) Server cannot find the epic from the session id; only the watch_epic call sets it. (3) Unverified, for the user to test by hand: two flag entries (maestro + design-studio) accepted; watch_epic prompt in auto mode (no installer allow rule written; skill tells the manager to allow mcp__plugin_maestro_epic__watch_epic once); real macOS ps path and a real claude parent are untested (QA probes use wrapper processes); 'a session without the flag drops events silently' is expected, not verified.
Post-mortem notes: one test FAIL round (the ps defect above) and one scribe PARTIAL (published skill sentence); a scribe stamp wrote to the main checkout by mistake (maestro-architecture SKILL.md and scribe-output/maestro-architecture.ast.json modified there; revert: git -C <main> checkout -- those two paths).
Suggested ticket changes: 247 (retire watch) should wait for real use of the channel and for the two-entry and auto-mode checks; add the macOS run of epic-doorbell-246-qa.test.ts before merge. Merge needs: the plugin.json version may need re-bumping by whoever merges if 245 landed 0.16.19 first (merge plan says whoever merges bumps).
