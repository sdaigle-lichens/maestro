# 408 manager review, round 1: direction brief

## Goal
In a pinned run, the git spawn planner reads a shell or git started behind a program that runs another program (env, nice, timeout, command, exec, xargs, sudo/doas, setsid, find -exec, time, flock, script, watch, parallel, stdbuf, ...). It reads them as it reads the same shell named directly, in both the string and argv forms. Programs that drop the pinned settings (env -i/-u/-C, env PATH=/GIT_*=, exec -c, sudo/doas before git) are refused.

## Deviations
- File split direction: the wrapper scan moved to a new leaf module, git-spawn-wrappers.ts (it imports only node:path and shell-names). protected-plugin.ts imports it, the reverse of file-size.md's wording ("new module imports from the old file"). There is no cycle, and every plugin-entries export is kept.
- No new tests yet: @backend handed off PARTIAL, and @test writes them next. The before-fix verdicts (from 2521d435) are in the channel payload, so the tests can be shown failing before the fix.

## Decisions
- Later words are scanned as the approval guard does; there is no per-wrapper option table (guard-design).
- A script refused under plain `bash -c` is refused behind a wrapper too, with the reason named (e.g. `env bash -c 'CI=1 pnpm test'` → "a variable assignment").
- Accepted false refusals, in catalogue row 44: a shell name used as a plain argument (`find . -name bash`, `xargs grep bash`, `timeout 5 pnpm run sh`); `docker compose -f x.yml exec app sh -c 'CI=1 …'`; an attached option holding a space behind a wrapper; `env -iS`; `env $X git status`; `nice -n $N git status`.
- Still not read, in the catalogue: a wrapper missing from the list (`firejail`); `env -i pnpm verify`; `parallel --tmpdir /tmp`.

## Touches
- apps/maestro/src/core/git-spawn-wrappers.ts (new), apps/maestro/src/core/protected-plugin.ts
- .claude/skills/guard-design/SKILL.md (row 44), guarded-files.txt
- plugins/maestro/.claude-plugin/plugin.json (0.16.161), plugins/maestro/scripts/lib/*.cjs (rebuilt)

## Sibling impact
Callers that reach the planner: applyExcludedRun (maestro-task-status, maestro-epic, worker-runtime, report-reconcile, agent-forks), verify_command in the tested merge flow and verifyMerged, the regenerate and worktree_teardown commands through runProjectCommand, and pinInstallerGit (argv only). A project's verify_command that wraps a shell with an assignment (e.g. `timeout 600 bash -c 'CI=1 …'`) is now refused at the host merge. The .claude/scripts mirrors stay stale until the host runs pnpm refresh:runtime at landing.

## Questions
- Is the reversed import direction of the split acceptable, given that it has no cycle?
