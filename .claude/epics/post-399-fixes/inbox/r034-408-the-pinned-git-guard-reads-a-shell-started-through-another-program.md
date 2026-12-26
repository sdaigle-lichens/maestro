# Report r034: 408-the-pinned-git-guard-reads-a-shell-started-through-another-program.md

- Task: 408-the-pinned-git-guard-reads-a-shell-started-through-another-program.md
- Written: 2026-12-26T22:31:36.552Z
- From session: post-399-fixes-408

# 408 done report (follow-up)

**Task-branch SHA:** fe190829e3dcb9000a9e8e8652b7c13d980ad708 on task-408 (on top of cdb2423e).

**Change:** test file only. The criterion-1 loop in git-wrappers-408.test.ts now iterates the module export WRAPPER_NAMES instead of a hardcoded list, so an added wrapper is covered automatically. Every existing case and assertion is kept. Export vs old list: identical (21 programs, same order); no program differs.

**What was run on it:** git-wrappers-408 + parity: 288 passed, 0 failed. just typecheck passed. just lint-file on the test file passed. full verification left to the landing.

**Known gap:** the test file now imports git-spawn-wrappers.ts, which does not exist at base 2521d435, so the before-fix count (163 of 232) no longer reproduces from that commit. The refusal-reason assertions are still open, as agreed.

Everything else in r032 stands. Waiting for the merge turn (base a0a352e4); main is not merged.
