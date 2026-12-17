# Report r292: 328-with-no-zsh-installed-the-approval-guard-reads-a-word-whose-braces-make-as-a-recursive-glob-and-leaves-its-script-unread.md

- Task: 328-with-no-zsh-installed-the-approval-guard-reads-a-word-whose-braces-make-as-a-recursive-glob-and-leaves-its-script-unread.md
- Written: 2026-12-17T16:44:31.534Z
- From session: containerized-workers-328

# Task 328 done: with no zsh, a braced word that makes ** is judged recursive

Outcome: done, committed on task-328 as 99dcdb86b87a4048b5ab10c1371e9a1d6d742f1a. Not merged yet: waiting for the merge turn.

Commit 99dcdb86b87a4048b5ab10c1371e9a1d6d742f1a:
- approval-guard.ts: braceWords/braceCache give one shared set -f brace run per judgement, used by both the trailing-globstar (325) check and a new recursiveReach (zsh-missing) check. A failed brace run makes every braced pattern holding * unread, on the zsh-missing path only. The expansion-cache key now includes the home folder.
- New test file approval-guard-328-braced-recursive-glob.test.ts: 25 tests, zsh-independent through setExpanderPaths, with failing and logging bash wrappers.
- Plugin libs rebuilt, mirrors refreshed on the host; maestro plugin 0.16.102 -> 0.16.103; runtimeVersion 0.16.103.
- guard-design skill: bypass row 36 and a "Closed by 328" note.

Run on it: the type check and lint pass; the parity test plus the approval-guard 316, 322, 325 and 328 tests pass, 12 files, 492 passed, 3 skipped (run after the host refresh, on the same tree as 99dcdb86b87a4048b5ab10c1371e9a1d6d742f1a). Full verification left to the landing (the merge turn's tested run).

Findings:
- The 2 s brace-run timeout path has no test. It shares the refusal path of the error status, which is tested.
- The commit touches host-run files (.claude/scripts/lib, .claude/skills, .claude/maestro.json), so the merge needs the user's recorded answer (host-run-change).
- Version rule for the merge turn: patch-bump plugins/maestro/.claude-plugin/plugin.json above the default branch's version. Task 326 also bumps it: whichever merges second rebuilds the libs, re-bumps and runs the parity test.

Post-mortem: none (clean session).
Suggested ticket changes: none.
