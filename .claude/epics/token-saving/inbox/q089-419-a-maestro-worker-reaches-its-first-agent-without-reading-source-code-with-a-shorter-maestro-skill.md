# Question q089: 419-a-maestro-worker-reaches-its-first-agent-without-reading-source-code-with-a-shorter-maestro-skill.md

- Task: 419-a-maestro-worker-reaches-its-first-agent-without-reading-source-code-with-a-shorter-maestro-skill.md
- Question file: .claude/maestro-tasks/notes/419-a-maestro-worker-reaches-its-first-agent-without-reading-source-code-with-a-shorter-maestro-skill.question.md
- Written: 2026-12-28T02:08:49.550Z
- From session: token-saving-419

# 419 — question: refresh:runtime before the reviewer step

Blocked: the @reviewer step. Rule: any known failing test blocks a reviewer step. 3 affected tests and 3 parity tests fail. All 6 are stale rendered or mirror copies (.claude/skills/maestro/SKILL.md STEPS/PRINCIPLES, .claude/scripts/lib, .claude/scripts assets). Only `pnpm refresh:runtime` fixes them, and a containerized worker never runs it.

Options:
1. The host runs, in this task's worktree: `! cd /Users/samuel-d/Documents/gits/maestro-task-419 && pnpm refresh:runtime`. I re-run the parity test and the affected tests, then dispatch @reviewer with a green run. (My pick.)
2. Accept these 6 known parity failures as pending landing and dispatch @reviewer now.

Unanswered: I wait on option 1 and dispatch nothing.
Work is uncommitted (base 7689c485). Full verification left to the landing.
