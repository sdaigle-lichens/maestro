# Report r120: 224-the-post-mortem-skill-checks-a-proposed-fix-against-earlier-decisions-and-says-how-to-digest-a-stopped-worker-s-session.md

- Task: 224-the-post-mortem-skill-checks-a-proposed-fix-against-earlier-decisions-and-says-how-to-digest-a-stopped-worker-s-session.md
- Written: 2026-12-07T16:39:17.788Z
- From session: containerized-workers-224

Approval request: commit stop for task 224, base commit 2dbeeaabb0564d27efb34c34bcba3bfdb58d328e (work uncommitted in /Users/samueldaigle/Documents/gits/maestro-task-224, branch task-224).

Changed (2 files): plugins/maestro/skills/maestro-post-mortem/SKILL.md (Step 5 pre-fix check incl. "already covered by <skill>" / "unchecked"; stopped-session digest via project path + --session <id>, log wiped at SessionEnd) and plugins/maestro/.claude-plugin/plugin.json 0.16.31 -> 0.16.32.
Made by @backend (maestro:backend), not @scribe, which is read-only on plugins/ (manager answer q002).
Helper check: node plugins/maestro/scripts/maestro-post-mortem.js /Users/samueldaigle/Documents/gits/maestro --session <real id> exited 0 on a non-current project path; either argument order works. No script change, so no libs/mirrors to refresh.
Verified: just verify green in the worktree (311 test files passed), parity test passed (44 tests). A first run was red on code-graph-plugin.test.ts because the text said "concept skill"; reworded, now green.
Escalation: this changes a published skill, so the user must approve.
Proposed commit message: docs(post-mortem): check a fix against earlier decisions first and digest a stopped session (plugin 0.16.32)
