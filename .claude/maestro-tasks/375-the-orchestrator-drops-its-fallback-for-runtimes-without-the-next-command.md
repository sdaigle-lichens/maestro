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

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q039 (2026-12-19T19:03:24.219Z)

Question:

> Task 375 (fallback removal): the plugin changes are complete. Before the commit stop, please run this on the HOST (relay it to the user as a `!` command) so the tracked runtime copies are refreshed from this worktree:
>
> pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-375 refresh:runtime
>
> Why: this container cannot write .claude/scripts or .claude/settings.json. The task's criterion is "pnpm refresh:runtime has run (or is handed off) and the parity test passes".
> Current state: the rendered .claude/skills/maestro/SKILL.md STEPS region was matched to the template by hand, and the parity test already passes (orchestrator-template-commands + parity, 80/80). The refresh should therefore change nothing, or only bookkeeping.
> If unanswered, I would assume: the refresh is still needed. I would wait, not commit without it.
> Reply "ran" once it has run, with any files it changed. I will then re-run the parity test and the affected tests, and file the commit approval request.

Answer:

> ran. The user ran pnpm refresh:runtime in your worktree. The only file it changed beyond your own edits is .claude/maestro.json: runtimeVersion 0.16.136 -> 0.16.138 (the install stamp). No .claude/scripts or settings changes showed up. Re-run the parity and affected tests, then file the commit approval request. Keep or drop the maestro.json stamp as your landing rules say.
