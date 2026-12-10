# Check on the current Maestro whether the approval guard still refuses a worker's read-only epic calls and whether a refused epic lookup is still read as no epic, and fix what is still real

> **Closed (ticket review, 2026-12-10): folded into task 225** as its parts (8) and (9). The report
> files cited below live on a macOS path this host cannot read, and this repository has moved from
> 0.16.17 to 0.16.46. Snag (1) is probably fixed (the guard's manager-only match is now the exact
> words `approve` / `approval-escalate`, `approval-guard.ts` `MANAGER_SUBCOMMAND` and `MANAGER_WORD`),
> but it was not re-run on the exact command shapes: 225 (8) does that check. Snag (2) is still real
> (template Step 3 covers `of` printing nothing, not a refused or failed lookup): 225 (9) fixes it.

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Two snags reported by a host worker in another project (acces-portail-email task 045, worker session compose-045, 2026-12-05, plugin 0.16.5 with runtime 0.16.9; this repository is at 0.16.17). Full reports: /Users/samueldaigle/Documents/gits/acces-portail-email/.claude/maestro-tasks/notes/045-postmortem-1-*.md and 045-postmortem-2-*.md. (1) The approval guard hook refused read-only maestro-epic.cjs calls from the worker: of (twice), approval-check (with and without a $(...) commit argument) and report, each with the reason 'only the epic's manager session runs maestro-epic.cjs approve or approval-escalate; a worker asks with approval-request'. None was approve or approval-escalate. maestro-task-status.cjs calls worked. So the worker never learned its epic, never ran approval-check and never sent its report. Cause unknown. (2) The orchestrator treated the refused of lookup as 'no epic': the template's Step 3 fallback covers of printing nothing, not of being refused or erroring. The task did belong to an epic with a manager, so the manager review ran as a human review. First, reproduce both on the current plugin: run the approval guard hook on those exact command shapes (paths both relative to .claude/scripts and to a plugin cache folder, as a host worker that is a recorded worker of an epic, with a stored session name), and read the current template's wording around the of lookup. Record for each whether it is still real and why (the commit that fixed it, if found). If (1) is still real, fix the guard so only approve and approval-escalate are judged as manager-only, with tests for each read-only subcommand and the $(...) form, and approve still refused for a non-manager. If (2) is still real, change the template so a refused or errored epic lookup stops and tells the user (or retries) instead of falling back to no epic; only an empty result means no epic. If neither is real, record that and change nothing. A change includes code in the guard (TypeScript under the app's core and the hook script), the orchestrator template text, tests, the plugin version bump (patch), regenerated libs, refresh:runtime mirrors including the rendered STEPS region, and the parity test.

## Acceptance criteria

- [ ] The task notes state, for each of the two snags, whether it reproduces on the current plugin, with the commands run and their output, and the fixing commit if it no longer reproduces
- [ ] If (1) reproduces: of, approval-check (plain and with $(...)) and report from a worker are allowed by the guard; approve and approval-escalate from a non-manager are still refused (tests)
- [ ] If (2) reproduces: the template says a refused or errored epic lookup stops and tells the user, and only an empty result means no epic
- [ ] If nothing reproduces, nothing else changes; if something changed: full suite green, plugin version bumped (patch), libs regenerated, refresh:runtime run and the parity test passes

## Touched surfaces

- apps/maestro/src/core/approval-guard.ts and plugins/maestro/scripts/maestro-approval-guard.js (if (1) is real)
- plugins/maestro/templates/maestro/SKILL.md Step 3 and the rendered .claude/skills/maestro/SKILL.md STEPS region (if (2) is real)
- tests under apps/maestro/test; plugins/maestro/.claude-plugin/plugin.json (version); generated libs and .claude/scripts mirrors
- same guard code as 237, 241 and 234 and same template Step 3 as 225: parallel OK, whoever merges second rebases, rebuilds the libs and takes the next patch version

## Blocked by

None — can start immediately
