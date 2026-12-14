# Report r015: 313-the-maestro-page-s-settings-cards-share-one-load-and-save-hook-and-one-card-frame-and-the-main-process-s-ipc-handlers-share-their-project-open-and-scope-helpers.md

- Task: 313-the-maestro-page-s-settings-cards-share-one-load-and-save-hook-and-one-card-frame-and-the-main-process-s-ipc-handlers-share-their-project-open-and-scope-helpers.md
- Written: 2026-12-14T21:07:36.209Z
- From session: worker-services-313

Outcome: task 313 done (default workflow). The /maestro settings cards share one settings-slice hook (useSettingsSlice) and one card frame (SettingsCard). ipc.ts has requireProjectRoot and scopedRoot. The worker-runtime data and set handlers build their reply with core workerRuntimeView.

Commit: 23adbbec on task-313, rebased onto main 038b254a; it was 79e3007f before the rebase.
Run on it: `tested --base 038b254a` (pnpm verify, the project's verify_command) exited 0: VERIFY PASSED, recorded GREEN. Full verification green on it.
Earlier checks before the commit: @test ran the unit project, 7755 passed, 0 failed; @reviewer found no blockers.

Findings:
- Following the m004 direction, all twelve settings cards use the hook and frame, and the six card tests were rewritten to check them through the hook.
- ChannelsCard, ForkedAgentsCard and RemovalCard keep their own code, each with a one-line comment; UncatalogedTagsCard uses the frame only.
- The worker-runtime set reply is now read back from the saved config (accepted at m004).
- Coverage gaps (from @test): useSettingsSlice's effects beyond the first render are not run in a DOM (the package has no jsdom). The six rewritten card tests check source text. No test runs the workerRuntimeSet reply path.
- Docs: maestro-config-model 2.29 (a new card uses the hook and frame), electron-shell-invariants 2.18 (the IPC helpers).

Post-mortem items recorded: p013 (auto mode denied channel writes in a worktree run), p014 (the ticket's "imports only" test limit contradicted the source-pinning card tests), p015 (the test agent ran the whole unit project and left background work running).

Suggested ticket changes: none for 313. A possible follow-up: a jsdom/Testing Library setup so the hook's effects and the cards' rendered behaviour can be tested instead of their source text.
