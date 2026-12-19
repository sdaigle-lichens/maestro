# The orchestrator drops its fallback for runtimes without the next command

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The orchestrator's "No action line arrived" block still carries "A runtime without `next`" and the manual routing that follows it (handoff-issues, loop-back plan-step, resume-target), about 2-3 KB loaded by every run. The user reports that no project using Maestro has a worktree left, and install/update refresh the template and the runtime scripts together. Confirm in code that /maestro-update cannot leave a project's template newer than its scripts; if it can, stop and ask the user instead of removing. Then remove the fallback. Template and rendered-copy edits, tests, and a plugin.json patch bump.

## Acceptance criteria

- [ ] The check that template and scripts are refreshed together is written in the report with the code it rests on
- [ ] Every removed instruction is listed; each case the fallback handled is shown to be covered by the `next` path, or named to the user
- [ ] Wording tests that pin the removed text are updated only with the rule they guard
- [ ] pnpm refresh:runtime has run (or is handed off) and the parity test passes

## Touched surfaces

- plugins/maestro/templates/maestro/SKILL.md and rendered .claude/skills/maestro/SKILL.md
- apps/maestro/test/core
- plugins/maestro/.claude-plugin/plugin.json (version)

## Blocked by

- `373-each-orchestrator-stop-prints-its-full-instructions-when-first-reached-instead-of-loading-them-with-every-run.md`
