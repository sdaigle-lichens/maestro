# Question q001: 438-the-test-agent-owns-every-test-and-one-command-finds-and-runs-the-tests-a-change-affects.md

- Task: 438-the-test-agent-owns-every-test-and-one-command-finds-and-runs-the-tests-a-change-affects.md
- Question file: .claude/maestro-tasks/notes/438-the-test-agent-owns-every-test-and-one-command-finds-and-runs-the-tests-a-change-affects.question.md
- Written: 2026-12-29T17:10:39.449Z
- From session: task-438

# 438: host refresh of the generated runtime copies needed before @reviewer

Blocked: the @reviewer step. 6 known failing tests block it (never approve a red suite).
- parity.test.ts ×3
- orchestrator-template-commands
- refresh-runtime-script
- reply-facts-433 on the .claude/skills/maestro/SKILL.md copy

Cause: the .claude copies are generated from plugins/maestro, and the change updated plugins/maestro. The container must not run `pnpm refresh:runtime`.

Needed, run on the HOST in the task worktree:
`! cd /Users/samuel-d/Documents/gits/maestro-task-438 && pnpm refresh:runtime`

Then I rerun `just affected-tests` here and dispatch @reviewer.

Options:
1. Host runs the refresh now (my pick).
2. Review now and defer the refresh to the landing. Not allowed while the suite is red, so not taken unless told.

Unanswered: I wait. No @reviewer dispatch.
