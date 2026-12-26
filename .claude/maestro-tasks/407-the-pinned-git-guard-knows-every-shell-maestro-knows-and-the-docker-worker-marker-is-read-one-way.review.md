# Manager review — task 407 (round 1)

## Goal
One shared set of shell names, used by the pinned-run git planner, the approval guard, the heartbeat and the hook proof. This closes the gap where ash, mksh, lksh, yash, posh and busybox sh passed with an unread `-c` script. Also one predicate that reads `MAESTRO_WORKER_RUNTIME` trimmed and lowercased.

## Deviations
- `containerRefreshAdvice` in four plugin scripts (approval-guard, human-review-gate, agent-forks, team-meeting) now delegates only to `maestro-check-runtime.cjs`. If that script is missing in a Docker worker, the advice falls back to the host text. Advice text only, no guard decision.
- An existing test in runtime-374-cli was renamed from "exactly 'docker' only" to "read as isContainerWorker reads it". This follows the ticket's new reading; no assertion was weakened.
- `fish` was added to the hook's literal `INTERPRETER_RUN` pre-filter (a union, so no shell is lost).

## Decisions
- New `apps/maestro/src/core/shell-names.ts` holds the 13 shells, with `busybox` kept separate. The planner's runner list is built from the set, and `busybox sh|ash -c` is read as the applet in both forms. Busybox applets that are not shells are not refused.
- New `apps/maestro/src/core/docker-worker.ts` holds `isContainerWorker`. Five readers keep their own copy because they must work without the libs or are self-contained: secret-guard, check-runtime, step1-gates, scripts/with-verify-slot.mjs, and the worker-runtime ref-guard (POSIX sh). A scan test allows only those five and checks that they trim and lowercase.
- Interpreter lists left separate: approval-guard `INTERPRETER` (JS runtimes), `OTHER_INTERPRETER` (python etc.), `WRAPPERS` (busybox as a wrapper), and the non-shell part of `REPL_RUN`.
- No present caller starts one of the previously missed shells in a pinned run.

## Touches
protected-plugin.ts, approval-guard.ts, approval-record-files.ts, session-heartbeat.ts, worker-hook-proof.ts, hook-arbitration.ts, worktree-deps.ts, worker-runtime.ts, plugin-entries/maestro-stop-instructions.ts, the two new helpers, 10 plugin scripts, the regenerated libs, guard-design catalogue row 43 and guarded-files.txt, plugin 0.16.158 → 0.16.159, and the new test shell-names-407.test.ts (119/119).

## Sibling impact
Tasks 403–405 share the version, the generated libs and possibly a plugin script line; whichever merges later rebuilds. 13 `.claude/scripts` mirrors are stale until `pnpm refresh:runtime` runs on the host at landing, so the parity test is red until then.

## Questions
- Is the advice-text fallback above acceptable?
- The builder noted a possible follow-up outside this ticket: `env bash -c` and `nice bash -c` in the shell-string form. Should it be queued?
