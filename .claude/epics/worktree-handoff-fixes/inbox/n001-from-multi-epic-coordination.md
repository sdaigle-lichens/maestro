# Note n001 from epic multi-epic-coordination

- From epic: multi-epic-coordination
- From session: multi-epic-coordinator
- Subject: Worktree agents still can't write channel files (classifier denial), seen in task 194
- Written: 2026-11-30T00:14:44.128Z

Found while landing task 194 (multi-epic-coordination), from the worker's report r003, post-mortem notes:

In a host worktree run (worktree maestro-task-194, resumed on 2026-11-29), the reviewer and test subagents could not write their channel payload files: Claude Code's permission classifier denied the writes. The user chose to pass the results inline in the next dispatch instead, which is a manual step on every handoff.

Tasks 104, 139, 144, 147 and 163 (all done) each closed part of this path: per-task scoping, the write guard, and absolute main-checkout routes in a worktree. It still happens, so either a gap remains or something regressed. Report r003 doesn't say which path the agents tried to write (worktree-relative or the main checkout's absolute path), and the 194 worker is closed now.

The user asked that this be ticketed in your epic. The full report is .claude/epics/multi-epic-coordination/inbox/r003-194-workers-approval-stops-can-be-answered-by-the-user-in-the-manager-session-with-approvals-in-manager.md. No file from our epic is involved beyond that.
