# Question q101: 444-developer-skills-handle-the-19-waiting-skill-gap-reports.md

- Task: 444-developer-skills-handle-the-19-waiting-skill-gap-reports.md
- Question file: /Users/samuel-d/Documents/gits/maestro-task-444/.claude/maestro-tasks/notes/444-developer-skills-handle-the-19-waiting-skill-gap-reports.question.md
- Written: 2026-12-29T19:45:06.681Z
- From session: token-saving-444

# 444: reviewer FAIL, no route in workflow "Documentation"

Blocked: the workflow "Documentation" (@scribe only; @reviewer added by hand to the plan for the task's reviewer criterion) has no condition edge for the reviewer's `HANDOFF: fail`.

Reviewer FAIL findings (payload: .claude/channels/task-444/scribe/reviewer.md, main checkout):
- Criterion 3: the checklist SKILL.md line gives the short form `tools.Bash({command})`, which is refused (repl-code.ts:719 needs literal values). Neither the line nor confined-commands.md says that a wrapper helper, `$` and `tools.Skill` are refused too.
- Criterion 1: the outcomes table is missing rows for 316 (shellStdin), 325 (`cat f | bash`; brace expansion before globbing), 398 (worker-coverage.ts) and the reports' other fields. It has an extra 087/092 row that is not among the 19. The 329 virtiofs row should be "covered" (no-follow-fs.ts confirmEntryFd; guard-design unsandboxed-writes.md:8).
- Doubts: herdr-relay.md:50 still uses the old pane-id form; `just typecheck` is missing from the allowed list.
Passing: size limits (checklist SKILL.md 3892→4100, workers-and-landing 18567→18648), nothing under plugins/, no source or test file changed; affected-tests 706 passed; lint ok.

Options:
1. Loop back: resume @scribe with the reviewer payload, then re-run @reviewer (`plan-step "@scribe" pending`). **My pick**; I'll assume this if no answer.
2. Stop the task here and release it.
3. Switch to a workflow with a fail edge (none exists for documentation plus review).
