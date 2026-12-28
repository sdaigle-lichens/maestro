# Manager notes, task 426

- NO CLEANUP after the merge (user, 2026-12-28): 426 is the test of the new agent reply size (task 425) and the user wants to run metrics first. No `finish-worker`, no container, session, transcript, channel or worktree removal until the user says so.
- After the merge: evaluate 426 with the user before writing the second task (EnterWorktree: the lone session moves into its worktree so it can commit). Look at: how often a `!` commit line was needed, orchestrator text and agent note sizes before and after, friction in lone runs.
- Second task, findings to carry over (plan review F9 to F14):
  - Live test first, run by the user (needs login), sandbox on, an exclusion and a deny rule in main's local settings, no `.worktreeinclude`.
  - Test: commit from the main session and from a subagent; session id unchanged; session state in the worktree and only the pointer in main; channel files in main still writable; task A then B; full landing.
  - The agent note must be right for: started in the worktree, entered it, absolute paths.
  - Tell "entered" from "started in" (both look alike from CLAUDE_PROJECT_DIR or cwd).
  - Return to main before `merge`: it removes the worktree the session stands in.
  - Cost: one approval prompt per run (path outside `.claude/worktrees/`). The user decides after the test.

## No cleanup, extended (user, 2026-12-28)

- User: "don't clean up 424 or 426 until I say so". No finish-worker, close-worker, prune, worktree/branch/session/transcript/channel removal for either task. The prune is project-wide: do not run it for any other task meanwhile.
- Metrics caveat: 426 had one red full run (worker-broke, 2 tests) and a fix round.
- Host run of the sandbox-skipped tests on 99df23ac: 144 passed, 3 skipped. Before the fix commit; the fix touches maestro-task-status.cjs, so run again on the new commit.
- 424 manager (maestro-mgr-c82c53c2) confirmed no cleanup/prune. Before 426 merges: tell it (SendMessage). 424 does not touch plugins/; it will tell me before it merges.
- Second host run of the sandbox-skipped tests, on the fix (uncommitted, after refresh): 144 passed, 3 skipped.
- MERGED 2026-12-28: a58f25eb, main eb57561e, not pushed. 424 manager told. Lone-run friction cannot be judged from 426 itself: its worker was a Docker worker on the old runtime (0.16.176).
- 424 holds the merge turn on 3eb4c229: commit nothing on main until its manager (maestro-mgr-c82c53c2) says it merged.
