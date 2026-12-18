# Report r013: 270-the-manager-reply-box-completes-skills-agents-and-files-and-keeps-a-draft.md

- Task: 270-the-manager-reply-box-completes-skills-agents-and-files-and-keeps-a-draft.md
- Written: 2026-12-18T15:55:09.042Z
- From session: manager-sidebar-270

Outcome: task 270 is done and committed on task-270 as 919b1e44d64314db81f25a5fd9ebfedd694c6263 (base 8a726670), with the user's recorded commit approval.

Run on it: `just typecheck`, `just lint` and `just check` pass, and the six affected unit test files (the three 270 files plus manager-page-268, isolation and discovery) give 141 passed, 5 skipped. Full verification left to the landing: the `tested` run in my merge turn.

What it does: managers:completions(key) returns skills and commands, agents (inserted as @agent-<name>, per your direction) and git-tracked files for the manager's own project root. The reply box completes on / and @, shows a coloured token preview, turns a dropped file into @path (relative inside the project, absolute outside it), sends on Enter, adds a line on Shift+Enter, and keeps a draft per manager in memory.

Findings:
- @test found one defect, a quoted @"agent-x" coloured as an agent. It is fixed and re-tested.
- @reviewer passed it with these warnings, none blocking: manager-completions.ts repeats the unknown-key message; `@.` (a dropped project root) previews as plain text; plugin commands are not listed.
- Checked by hand at acceptance: file drop, Enter/Shift+Enter, drafts surviving a switch between managers, and @agent-<name> and quoted @"path" through herdr.

Merge turn notes:
- The commit changes apps/maestro/.claude/skills/{managers-rail,electron-shell-invariants}/SKILL.md (scribe docs), so the merge needs a host-run-change answer.
- No plugins/ files changed, so no version bump applies.
- After merging 269 I will make the "answer this in herdr" text fit when 269's buttons show.

Post-mortem: nothing recorded (a clean session; the one test defect was the normal loop).
Suggested ticket changes: none.
