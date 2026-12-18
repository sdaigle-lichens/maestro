# Manager review — task 344, round 1

## Goal
/maestro:maestro-update in a sandboxed session after a plugin bump asks for at most one `!` line (the allow-list apply); every other step runs in the session, and a step that must leave the sandbox prints one exact `!` line, never a stack trace.

## Deviations
- Finding 1/2: the excluded-command paths stay versioned (the protection the ticket asked to keep). Fix is the flow: SKILL.md step 1 now stops for the one `! <applyCommand>`, re-runs the dry run to confirm, then runs installer/renderer/fork update itself.
- A new pinned excluded command `report-reconcile` (installed plugin copy only, `--project <main> *`) was added. Side effect: the minimum protected plugin version rises to 0.16.117, so an older installed plugin stops counting as protected until updated.
- Because `report-reconcile apply` now runs outside the sandbox, it reads manifest/merged files only inside the project (regular files, no .git, no symlinks, no extra hard links, at most 1 MiB). Existing tests that put the merged file in a temp dir outside the project were moved inside it.

## Decisions
- Finding 3: an unopenable report store prints one JSON line `{"ok":false,"refused":…,"run":"<exact ! command>"}` and exits 1; with the new excluded entry the step normally succeeds in the sandbox.
- Finding 4: `list` prints a short summary per copy (<30 KB for three copies, tested); `show <agent>` gives one copy's full texts; `list --full` keeps the old output.
- Finding 5: root cause was an unguarded `proc.cwd()` in protected-plugin.ts; fixed, with a deleted-cwd test across the update flow's scripts.
- Finding 6: `apply --manifest <file>` applies every approved merge; a copy whose hash moved is refused alone, the others are applied.
- Plugin 0.16.116 → 0.16.117 (patch).

## Touches
apps/maestro/src/core/{protected-plugin.ts, report-reconcile.ts}, plugin-entries/{maestro-report-reconcile.ts, maestro-skill-availability.ts}; regenerated libs maestro-epic / maestro-report-reconcile / maestro-skill-availability; plugins/maestro/scripts/{maestro-report-reconcile.cjs, maestro-sandbox-allow.cjs, maestro-task-status.cjs (comment)}; maestro-update SKILL.md and references report-reconcile.md, forked-agents.md; plugin.json; tests: new report-reconcile-344.test.ts, updated protected-copy-floor-319, report-reconcile, report-seeds-reconcile-340, sandbox-allow-script.

## Sibling impact
- Raising the protected floor to 0.16.117 affects every flow that checks for a protected installed copy (installs, task-status excluded commands) until users update the plugin.
- Developer skill updating-maestro still names the old floor and lacks the report-reconcile entry (queued for @scribe).
- `pnpm refresh:runtime` must run on the host before the commit stop (parity test red only for stale mirrors).

## Questions
- Is raising the minimum protected version to 0.16.117 (to add the report-reconcile excluded command) acceptable, versus the ticket's alternative of only printing a `!` line for reconcile?

## Verified
Uncommitted working tree on task-344 (base 0c03187f). Type check, lint, Prettier and 63 affected test files pass (1671 passed, 5 skipped); parity.test.ts red only for stale .claude/scripts mirrors pending `pnpm refresh:runtime`. Full verification left to the landing.

## Commit proposal (commit stop)

Base 0c03187f (HEAD). Stages 31 paths by name; **.claude/settings.json is left unstaged** (manager answer q002: the refresh's local-hook fallback must not be committed).

Files: .claude/maestro.json, .claude/scripts/lib/maestro-epic.cjs, .claude/scripts/lib/maestro-report-reconcile.cjs, .claude/scripts/lib/maestro-skill-availability.cjs, .claude/scripts/maestro-report-reconcile.cjs, .claude/scripts/maestro-task-status.cjs, .claude/skills/guard-design/SKILL.md, .claude/skills/installing-maestro/SKILL.md, .claude/skills/updating-maestro/SKILL.md, apps/maestro/src/core/plugin-entries/maestro-report-reconcile.ts, apps/maestro/src/core/plugin-entries/maestro-skill-availability.ts, apps/maestro/src/core/protected-plugin.ts, apps/maestro/src/core/report-reconcile.ts, apps/maestro/test/core/protected-copy-floor-319.test.ts, apps/maestro/test/core/report-reconcile.test.ts, apps/maestro/test/core/report-seeds-reconcile-340.test.ts, apps/maestro/test/core/sandbox-allow-script.test.ts, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/lib/maestro-epic.cjs, plugins/maestro/scripts/lib/maestro-report-reconcile.cjs, plugins/maestro/scripts/lib/maestro-skill-availability.cjs, plugins/maestro/scripts/maestro-report-reconcile.cjs, plugins/maestro/scripts/maestro-sandbox-allow.cjs, plugins/maestro/scripts/maestro-task-status.cjs, plugins/maestro/skills/maestro-update/SKILL.md, plugins/maestro/skills/maestro-update/references/forked-agents.md, plugins/maestro/skills/maestro-update/references/report-reconcile.md, scribe-output/guard-design.ast.json, scribe-output/installing-maestro.ast.json, scribe-output/updating-maestro.ast.json, apps/maestro/test/core/report-reconcile-344.test.ts

Verified on this tree: type check pass; parity.test.ts + 6 affected test files: 7 files, 215 passed (after the host's refresh:runtime). Full verification left to the landing.

Message:

```
feat(maestro): maestro-update needs at most one ! line in a sandboxed session (344)

- Step 1 stops for the single allow-list apply, re-checks, then runs the
  installer, renderer and fork update in the session.
- New pinned excluded command report-reconcile (protected floor 0.16.117);
  apply refuses symlinked or hard-linked write targets and inputs outside the
  project.
- report-reconcile: unopenable store prints one JSON line with the exact !
  command; list prints a short summary (show <agent> / --full for full texts);
  apply --manifest applies every approved merge in one run.
- Scripts given an absolute project folder no longer read the cwd.
- Plugin 0.16.116 -> 0.16.117; libs regenerated, .claude/scripts mirrors and
  developer skills (updating-maestro, installing-maestro, guard-design) updated.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Follow-up for the user: update the installed plugin to 0.16.117 (/plugin, then /reload-plugins) before the next refresh:runtime, or the local-hook fallback returns.


## Commit proposal (merge turn 2, version commit on ddab3297)

Staged by path, .claude/settings.json NOT staged:
.claude/maestro.json, .claude/scripts/lib/maestro-epic.cjs, .claude/scripts/lib/maestro-skill-availability.cjs, .claude/skills/installing-maestro/SKILL.md, .claude/skills/updating-maestro/SKILL.md, apps/maestro/src/core/protected-plugin.ts, apps/maestro/test/core/protected-copy-floor-319.test.ts, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/lib/maestro-epic.cjs, plugins/maestro/scripts/lib/maestro-skill-availability.cjs

Message:
    chore(maestro): take 0.16.118 after merging main's 0.16.117 (344)

    - plugin.json and maestro.json runtimeVersion 0.16.118
    - PINNED_COMMANDS_MIN_VERSION 0.16.118: main's 0.16.117 (342) has no report-reconcile
    - libs rebuilt, mirrors refreshed on the host

Verified on the working tree over ddab3297: parity + 5 affected files, 6 files, 194 passed. Full verification left to the landing (tested --base 45e74ebf after this commit).


## Merge proposal (merge turn 2)

Merge task-344 at 1fe6b9765da8c900bf5e1c120f063e3b0f78e57d into main (contains 45e74ebf). tested --base 45e74ebf: GREEN, pnpm verify exited 0 on 1fe6b976 (log .claude/logs/verify-20261218T124454.log); full verification green on it.
The branch changes host-run files (.claude/scripts/lib/*, .claude/skills/*, .claude/maestro.json, plugin source), so it needs the user's recorded answer (host-run-change). .claude/settings.json is not changed by the branch. Version 0.16.118 (patch, per plugin-publishing).
After the approval, `maestro-task-status.cjs merge` prints the host-side command; I send a Merge request: report with it.
