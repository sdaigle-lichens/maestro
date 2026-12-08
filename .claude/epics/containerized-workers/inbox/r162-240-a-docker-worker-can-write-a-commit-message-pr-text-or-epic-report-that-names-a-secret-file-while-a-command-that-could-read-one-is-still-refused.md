# Report r162: 240-a-docker-worker-can-write-a-commit-message-pr-text-or-epic-report-that-names-a-secret-file-while-a-command-that-could-read-one-is-still-refused.md

- Task: 240-a-docker-worker-can-write-a-commit-message-pr-text-or-epic-report-that-names-a-secret-file-while-a-command-that-could-read-one-is-still-refused.md
- Written: 2026-12-08T20:10:28.239Z
- From session: containerized-workers-240

# Report 240: done

**Outcome:** committed on task-240 as 11538c60501fe3205bb6a6a67a33b81d94d5af02 (the commit approved at the stop for 3cdf092c; the content is the verified tree, nothing changed in between). Not merged, not pushed.

**Verified:** on that tree, just verify was green (lint, check, typecheck, test: 6340 passed, 14 expected fail, 6 skipped, 0 failed) and the parity test passed 44 of 44 after the host's refresh:runtime. Secret-guard tests: 191 pass (secret-guard-233 extended, secret-guard-240-r4 new).

**Findings:** four test rounds each found a flag-parsing bypass (-Fm cluster, words after --, backslash-newline, quoted or expanded --), fixed by an allowlist of plain words that fails closed. Known 233 gaps left out of scope and written in hooks.md: names in a brace list, option values glued to a secret name, @-prefixed names (follow-up 274).

**Post-mortem notes:** the guard refused the test agents' own probe text naming secret files, so they built names from pieces; one agent's REPL call hit the commit-word approval gate and used placeholders. Round 2's bare "HANDOFF: FAIL" had no route and went to the manager as q009.

**Version:** plugin 0.16.43 (main 0.16.42; 271 took 0.16.41, 272 0.16.42). Rebase skipped in the container; the host merge integrates main.

**Next:** merge request follows.
