# Manager review brief — task 324 (round 1)

## Goal
In a Docker worker, `excluded worktree` and `excluded freeform-check` print a plain command (no `! `) that the worker runs itself: `node <main>/.claude/scripts/maestro-task-status.cjs --project <main> <id>`, the project's runtime copy, the same pattern as the containerized approval-check. Every other id and every host line stays byte-identical.

## Deviations
- None from the ticket's scope. `excludedCommandText` (shared with `maestro-sandbox-allow.cjs --print`) is deliberately left unchanged; the container branch is a new helper called first in `protectedCommandWithWhy` (the `excluded` path), so only `excluded` output changes.
- Criterion 3 (the printed script reports the project runtime version) is met by construction (it runs `.claude/scripts`), not by a dedicated test; @test will add evidence.

## Decisions
- Trigger is exact `MAESTRO_WORKER_RUNTIME === "docker"` and only ids worktree / freeform-check.
- Plugin patch bump 0.16.99 → 0.16.100.

## Touches
- apps/maestro/src/core/protected-plugin.ts (new helper `workerRunsItself`)
- plugins/maestro/scripts/maestro-task-status.cjs (help comment clause only)
- plugins/maestro/templates/maestro/SKILL.md (one Step 2 sentence)
- plugins/maestro/scripts/lib/maestro-skill-availability.cjs, maestro-epic.cjs (regenerated)
- plugins/maestro/.claude-plugin/plugin.json
- apps/maestro/test/core/protected-copy-docker-324.test.ts (new, 31 tests, incl. an end-to-end adopt-existing-worktree run)

## Sibling impact
Shares plugin.json version with other containerized-workers tasks; the merge turn brings main in. The .claude/scripts mirrors and rendered STEPS need `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-324 refresh:runtime` on the host before the commit stop (requested separately).

## Questions
None.

## Verified
Commit to be made on task-324 from HEAD a7e18d8b (uncommitted work below). Run on the working tree after the host's `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-324 refresh:runtime`: `pnpm --filter maestro exec vitest run` on parity, orchestrator-template-commands, protected-copy-docker-324, protected-copy-289, protected-copy-floor-319, excluded-merge-289 → 6 files, 164 passed, 0 failed; `pnpm --filter maestro typecheck` → exit 0. Full verification left to the landing (the merge turn's `tested --base` run).

## Proposed commit (commit stop)
Files (staged by path): apps/maestro/src/core/protected-plugin.ts, apps/maestro/test/core/protected-copy-docker-324.test.ts, plugins/maestro/.claude-plugin/plugin.json, plugins/maestro/scripts/maestro-task-status.cjs, plugins/maestro/scripts/lib/maestro-epic.cjs, plugins/maestro/scripts/lib/maestro-skill-availability.cjs, plugins/maestro/templates/maestro/SKILL.md, .claude/scripts/maestro-task-status.cjs, .claude/scripts/lib/maestro-epic.cjs, .claude/scripts/lib/maestro-skill-availability.cjs, .claude/skills/maestro/SKILL.md, .claude/maestro.json (runtimeVersion 0.16.100, from refresh:runtime), .claude/skills/maestro-architecture/SKILL.md, .claude/skills/workers-and-landing/SKILL.md, scribe-output/maestro-architecture.ast.json, scribe-output/workers-and-landing.ast.json

Message:
    feat(maestro): docker worker runs excluded worktree/freeform-check itself (324)

    In a Docker worker, `excluded worktree` and `excluded freeform-check` now print a
    plain command (no leading `! `) running the project's .claude/scripts copy of
    maestro-task-status.cjs pinned with --project, so the worker runs it itself and it
    matches the project runtime version. Every other id and all host output are unchanged.
    Adds the Step 2 template line and help-comment clause, regenerates the plugin libs and
    mirrors, documents the case, and bumps the plugin to 0.16.100.

    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

Note: the branch changes host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json), so the merge needs the user's recorded answer (host-run-change).

## Merge turn (commit stop for the branch tip)
Branch tip: 2630974ce02312de61f4bd4604808b0dec3bedd9 (the commit approved above as a7e18d8b+work). Planned under this approval: `git -C /Users/samueldaigle/Documents/gits/maestro-task-324 merge a7e18d8bd623a122b18fa79ff5c7d9d4583b8b89` (expected no-op, main has not moved), then `tested --base a7e18d8b` for the full suite in the container.

## Merge plan (merge stop)
Commit: 2630974ce02312de61f4bd4604808b0dec3bedd9 on task-324, containing a7e18d8b (`git merge a7e18d8b`: Already up to date).
Suite: `tested --base a7e18d8b` → `pnpm verify` exited 0, "VERIFY PASSED", "recorded GREEN for 2630974ce023 containing a7e18d8bd623" (log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261217T152303.log). Full verification green on it.
Plan: after approval, `maestro-task-status.cjs merge` in the container prints the host-side `excluded merge` command; the manager or user runs it on the host (git only, --no-ff into the default branch, worktree removed, branch deleted). The branch changes host-run files (.claude/scripts/**, .claude/skills/**, .claude/maestro.json): needs the user's recorded answer (host-run-change). Version rule: plugin.json patch bump (0.16.100), re-bump on the host only if main moved past 0.16.99.
