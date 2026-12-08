# Report r153: 232-developers-changing-a-maestro-guard-have-a-skill-that-says-to-fail-closed-from-the-start-and-lists-the-bypasses-found-so-far.md

- Task: 232-developers-changing-a-maestro-guard-have-a-skill-that-says-to-fail-closed-from-the-start-and-lists-the-bypasses-found-so-far.md
- Written: 2026-12-08T16:07:57.208Z
- From session: containerized-workers-232

Approval request: commit, task 232, base commit 214ef2a76db3625380a5546c570f891e30687998 (work is uncommitted in /home/superadmin/gits/maestro-task-232).

Proposed message: docs(skills): guard-design skill for changing a Maestro guard (task 232)

Changed: new .claude/skills/guard-design/SKILL.md; two links in .claude/skills/maestro-architecture/sub-concepts/hooks.md; guard-design added to referenced_skills of the backend and reviewer instances in .claude/maestro.json (orchestrator re-render produced no change). Nothing under plugins/, no source change.
Verified: just check passes. Full suite not run yet (docs and config only).
This touches a skill and maestro.json, so it needs the user's own approval, not a manager record alone.
