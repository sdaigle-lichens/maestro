# Each orchestrator stop prints its full instructions when first reached instead of loading them with every run

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

The orchestrator template's Step 3 carries, in every /maestro run, the full bodies of the manager review, human review, approval check, approvals_in_manager and manager_approval flows, the questions-to-manager rule and the per-issue handling of handoff-issues (Step 3 is about 26 KB of the 46.6 KB rendered orchestrator). Move each body out of the always-loaded text so it is printed when the run reaches that stop. A project-copy command (a maestro-task-status.cjs subcommand in .claude/scripts, refreshed together with the template, so a gap between the installed plugin's hooks and the project's template never drops a rule) prints the body. The hook's STOP:/ASK: line and the approval-request/approval-check output repeat that command; they are never the only source. The printed text may choose by what is known at that moment: the active task, its epic, the worker's RECORDED launch approval mode (never the current maestro.json), MAESTRO_WORKER_RUNTIME. The full body prints the first time a stop is reached in a run, and a one-line reminder after that (the flag held in the run's plan or log). For each moved rule the always-loaded text keeps its trigger and its exact first command (including the host's `excluded approval-check` form and "alone in its call"), plus the hard rules: never bypassed, a manager line is never the user's approval, never approve a red suite. Only the rest of the body moves. Code changes in apps/maestro/src/core plugin-entries (then regenerate the plugin libs and run refresh:runtime), template and rendered-copy edits, tests, and a plugin.json patch bump. No new `!` line is expected; if one is needed, list it with the allowed-tools entry it needs so the user adds it by hand or tickets it (installs do not sync allowed-tools).

## Acceptance criteria

- [ ] Every instruction moved out of the template is listed with the command that now prints it (epic quality bar); no rule, branch or edge case is lost
- [ ] For each moved rule the always-loaded line states its trigger and exact first command, including the host's `excluded approval-check` form and "alone in its call"; the approval check, `blocked` handling and questions-to-manager rule keep their triggers
- [ ] The body is printed by a .claude/scripts project-copy command refreshed with the template; the hook and approval output only repeat that command
- [ ] Text that depends on the approval mode is chosen from the worker's recorded launch mode, never the current maestro.json
- [ ] A stop's full body prints once per run, then a one-line reminder
- [ ] The report gives the template byte count before and after AND an estimated per-run token total for a typical run in this repo (manager review, at least one human review, commit and merge approval checks, both approval modes on), before and after
- [ ] Wording tests that pin these rules (orchestrator-template-commands, human-review-gate's "same words", containerized-merge-wording-189 and any other) follow each rule to its new place; a pin is dropped only with its rule
- [ ] Any new `!` line is listed with its allowed-tools entry for the user
- [ ] pnpm refresh:runtime has run (or the `! pnpm refresh:runtime` hand-off is given) and the parity test passes

## Touched surfaces

- plugins/maestro/templates/maestro/SKILL.md and the rendered .claude/skills/maestro/SKILL.md (STEPS region)
- apps/maestro/src/core/plugin-entries (maestro-task-status, maestro-epic, next-action / handoff-issues output) -> plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated)
- apps/maestro/test/core (template wording pins)
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with the post-mortem, app-skill and manager-reload tasks of this batch and with 371: whoever merges second merges main in, re-bumps and reruns refresh:runtime

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q038 (2026-12-19T18:37:10.189Z)

Question:

> Task 373 needs a runtime refresh on the HOST before its commit stop (the container's .claude/scripts and settings are read-only by design).
>
> Please ask the user to run exactly this in a host session:
>
> ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-373 refresh:runtime
>
> Why: the change adds lib/maestro-stop-instructions.cjs and updates maestro-task-status.cjs, maestro-epic.cjs, lib/maestro-session.cjs and lib/maestro-epic.cjs; their .claude/scripts mirrors are stale, so parity.test.ts fails only for that reason.
> If unanswered I would wait; I will not commit before it has run. Once you confirm it ran, I re-run the parity test and the affected tests, then send the commit request.

Answer:

> The user ran pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-373 refresh:runtime on the host. Re-run the parity test and the affected tests, then send the commit request.
