# Task 316 — direction brief (manager review, round 1)

## Goal
The approval guard judges the script a shell actually runs, however it is handed to the shell (option bundle before the file, stdin via `/dev/stdin` or `-s`, options from a variable, unquoted echo piped in, `bash < file`, zsh pipe before a here-string), and fails closed when it cannot read it. The task validator writes its tracker through the shared `writeAtomic`.

## Deviations
- Scope grew slightly toward the same goal: `source` / `.`, process substitution and `-e -c` are now judged too, and producers the guard cannot read (`base64 -d`, a subshell piped in, `echo` with a backslash, a script created on the same line, a FIFO) are refused (fail closed).
- Side effect of failing closed: a bare interactive `bash`, and `git pull && bash setup.sh` when `setup.sh` does not exist yet, are now refused.
- Not covered, flagged as known limits: `$(cat file)` inside `-c`/`eval` text, `node /dev/stdin`, csh/tcsh/fish, and a `$` path as the script, which still fails open (the existing accepted limit).

## Decisions
- The shell judging is rebuilt around a single `judgeShellRun` in approval-guard.ts. A real hit from a readable script outranks a "cannot read" refusal.
- `writeAtomic` reaches the hand-written validator through the generated `lib/maestro-session.cjs` (re-exported from the `maestro-session.ts` plugin entry), so it is required by its `.cjs` name.
- Plugin version bumped one patch: 0.16.89 → 0.16.90.

## Touches
- apps/maestro/src/core/approval-guard.ts
- apps/maestro/src/core/plugin-entries/maestro-session.ts
- plugins/maestro/scripts/maestro-validate-tasks.js
- plugins/maestro/scripts/lib/maestro-session.cjs, maestro-epic.cjs (regenerated)
- plugins/maestro/.claude-plugin/plugin.json
- apps/maestro/test/core/approval-guard-316.test.ts (new; 28 of its 36 tests fail against the pre-change guard)
- Pending: the `.claude/scripts/` mirrors (`pnpm refresh:runtime` was blocked by the sandbox, so the user runs it).

## Sibling impact
- Task 289 also touches approval-guard.ts, the generated libs and the plugin version. Per the ticket there is no fixed order: whichever merges second brings in main, rebuilds the libs and re-bumps the patch.

## Questions
- Is the broader fail-closed refusal (a bare interactive `bash`; running a script the same command line creates or pulls) acceptable for this epic?
