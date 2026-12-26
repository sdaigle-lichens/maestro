# Report r026: 407-the-pinned-git-guard-knows-every-shell-maestro-knows-and-the-docker-worker-marker-is-read-one-way.md

- Task: 407-the-pinned-git-guard-knows-every-shell-maestro-knows-and-the-docker-worker-marker-is-read-one-way.md
- Written: 2026-12-26T14:27:23.327Z
- From session: post-399-fixes-407

# Task 407 done report

**Outcome:** done. All planned steps SUCCESS: @backend, manager review (m004 on-track), @reviewer--cold-review, @test, @reviewer, @scribe.
**Commit:** a0bcc6851d7699a1a04e3bb1a2810b79a703ae40 on task-407 (base 9b2f881d).
**Run on it:** after the host `pnpm refresh:runtime`: parity.test.ts 44/44; 16 affected test files 954 passed / 5 skipped; `just typecheck` ok; lint and Prettier clean (reviewer). Full verification left to the landing (merge-turn `tested` run).

## Required by the ticket
- **Present callers of the missed shells in a pinned run:** none. ash, mksh, lksh, oksh, pdksh, yash, posh, fish and busybox appear in apps/maestro/src, plugins/maestro/scripts and scripts/ only in the lists themselves.
- **Lists left separate, with the reason:**
  - approval-guard `INTERPRETER`: JavaScript runtimes, judged as programs.
  - approval-guard `OTHER_INTERPRETER`: python and similar, not shells.
  - `INTERPRETER_RUN` in maestro-approval-guard.js: a pre-filter that runs before any bundle loads, so it stays a literal. `fish` was added, and a test checks it covers every shell in the set plus busybox.
  - `WRAPPERS`: busybox is a wrapper there, so its applet is judged as the program.
  - The non-shell part of `REPL_RUN`. Its shell part now comes from the set.
- **Self-contained marker readers** (allowed by the scan test):
  - docker-worker.ts itself
  - maestro-secret-guard.js
  - scripts/with-verify-slot.mjs
  - maestro-check-runtime.cjs and maestro-step1-gates.cjs, which must work without the libs (392, 406)
  - The worker-runtime ref guard reads it in POSIX sh (`shExitUnlessContainerWorker`), the same way.

## Manager's requested items
- **Advice fallback:** `containerRefreshAdvice` in maestro-approval-guard.js, maestro-human-review-gate.js, maestro-agent-forks.cjs and maestro-team-meeting.cjs now calls only maestro-check-runtime.cjs. If that script is missing in a Docker worker, they give the host advice text. Text only, no guard decision.
- **runtime-374-cli.test.ts:** the case "exactly 'docker' only" became "read as isContainerWorker reads it". The changed expectation: `Docker` and ` docker ` now render the worker text, where they rendered host text before, because the ticket requires one trimmed, lowercase reading. Unset, empty and `host` still render host text; no host assertion was removed.
- **Version:** 0.16.159 on the branch; it becomes 0.16.160 when main is brought in during the merge turn.

## Findings and warnings (non-blocking)
- busybox applets that run git but are not shells, such as `busybox xargs git add`, are now refused, the same as plain `xargs git`.
- `fish -c` is now read with POSIX rules by the approval guard, which is stricter.
- maestro-sandbox-allow.cjs: in a Docker worker it now loads its bundle (`sandboxLib().isContainerWorker()`) before deciding.
- Edge cases with no test of their own:
  - a busybox applet built at run time, in the shell-string form
  - sandbox-allow and task-status with `Docker`
  - the advice fallback when check-runtime is missing
- New tests failing before the fix: shown only by @backend's run (51 of 108 failed). @test did not revert the fix to show it again.
- env/nice wrapping `bash -c` in the shell-string form: left out of this ticket; the manager is raising it.
- The scribe left unmatched enrichment entries for workers-and-landing and maestro-architecture (`code-graph enrich prune` not run).

## Post-mortem
Clean session; nothing recorded.

## Suggested ticket changes
None.
