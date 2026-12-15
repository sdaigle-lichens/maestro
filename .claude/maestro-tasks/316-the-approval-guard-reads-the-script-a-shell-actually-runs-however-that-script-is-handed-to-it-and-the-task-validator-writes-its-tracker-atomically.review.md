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

## Proposed commit (landing)

Commit on task-316 at base ece8b53a, staging only the task's files by path. These are the 17 modified files listed by `git status` and the 9 new test files under apps/maestro/test/core/ (approval-guard-316*.test.ts, maestro-validate-tasks-316.test.ts).

```
fix(guard): judge the script a shell actually runs, fail closed when unreadable; atomic task tracker (316)

- approval-guard: expand script words with a real shell (argv only, no rc files, minimal env, 2 s timeout),
  judge stdin, -s, option bundles, startup files, piped echo, `bash < file`, zsh pipe before a here-string,
  and built -c/eval text; refuse what cannot be read and name a workaround
- maestro-validate-tasks writes its tracker through writeAtomic
- two pre-existing tests edited with the user's approval (isolation spawner list, qa-probes-187 printf gap)
- plugin 0.16.90; libs and .claude/scripts mirrors refreshed; guard-design skill v2.9
```

Checks on it:
- 316 set: 522 passed, 4 expected fail, 5 skipped.
- Affected set (79 files): 2751 passed, 13 expected fail, 5 skipped.
- Parity: 44/44.
- Typecheck, lint and Prettier: green.
- Reviewer: SUCCESS.
- Full verification left to the landing (the merge turn's `tested` run).

The branch changes host-run files (`.claude/scripts/**`, `.claude/skills/**`, `.claude/maestro.json`), so the merge needs the user's host-run-change answer.

## Merge turn: merge-commit approval (HEAD ce4d53e8)

Merge turn at base 76aeceee:
1. Detach HEAD at ce4d53e8 and run `git merge 76aeceee5f16c0f94b5929c341acab106548727e`.
2. Resolve the expected conflicts and commit:
   - .claude/skills/guard-design/SKILL.md: keep both 317's and 316's sections;
   - scribe-output/guard-design.ast.json: regenerate or take the union.
3. Advance task-316 to the merge commit.
4. After the user's refresh:runtime: re-bump the plugin above 317's 0.16.90 (to 0.16.91), and commit the rebuilt libs and mirrors.

## Merge turn: version-bump commit (HEAD dad15386)

Merge commit dad15386 merges main 76aeceee. Conflicts were resolved as follows:
- guard-design SKILL.md: stamp only, set to v2.10 at 2310abaa.
- guard-design ast.json: re-extracted.

The rebuilt libs are identical. Parity passes 44/44 after the user's refresh:runtime.

Proposed commit, staging plugins/maestro/.claude-plugin/plugin.json and .claude/maestro.json:

    chore(plugin): bump maestro to 0.16.91 above 317's 0.16.90 (316)

## Merge plan (task-316 at 5ab64dda into main)

Full verification green on it:
- `tested`, base 76aeceee: VERIFY PASSED (`pnpm verify` exit 0), run unsandboxed by the user.

merge-plan reports BEHIND 1 main, merges=clean. Main moved by 772393b1, an unattended skills docs update:
- skill stamps;
- scribe-output;
- scribe.config.json.

`merge` may treat scribe.config.json as more than bookkeeping and ask for a new turn.

Steps, as printed by merge-plan:
1. set-aside: stash the main checkout's local `.claude/maestro.json` change (removes `"manager_channels": true`) as maestro-merge-task-316.
2. merge (SANDBOX-BLOCKED, run by the user): maestro-task-status.cjs merge <task>.
3. restore-stash: pop maestro-merge-task-316.

Bookkeeping committed by the merge itself: epic inbox r230–r233, post-mortem.json, state.json, this review file, status.json.

Host-run files changed by the branch need the user's host-run-change answer:
- .claude/scripts/**;
- .claude/skills/guard-design;
- .claude/maestro.json.
