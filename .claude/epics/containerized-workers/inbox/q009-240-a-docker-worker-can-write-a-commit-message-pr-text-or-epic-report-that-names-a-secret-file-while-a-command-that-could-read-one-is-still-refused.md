# Question q009: 240-a-docker-worker-can-write-a-commit-message-pr-text-or-epic-report-that-names-a-secret-file-while-a-command-that-could-read-one-is-still-refused.md

- Task: 240-a-docker-worker-can-write-a-commit-message-pr-text-or-epic-report-that-names-a-secret-file-while-a-command-that-could-read-one-is-still-refused.md
- Question file: /tmp/claude-1000/q240.md
- Written: 2026-12-08T18:34:47.283Z
- From session: containerized-workers-240

# Question for 240: unrouted @test verdict

@test (round 2) ended with the bare label "HANDOFF: FAIL", which matches no condition edge of the Backend workflow (edges: "FAIL: backend code (a test exposes a defect)" and the same-defectClass-as-previous-rounds one). I will not pick an edge myself.

What @test reported: the secret-guard file passes (126/126), lint, check and typecheck are green, the full suite is green except parity (needs host refresh:runtime). It could not run live probes (its own REPL calls naming a secret file are refused by the guard) and found, by reading the source, four unverified candidates:
1-3. Names split by quoting, backslash or braces (raw text differs from the shell-parsed name). These look like the accepted "names built at run time" limit of task 233, and exist without this change.
4. A quoted "--" ends options in the shell, but blankFlagValues does not break on it, so a following -m value is blanked and a pathspec named after it is not judged. This one is introduced by this change.

Options: (a) route as "FAIL: backend code": backend fixes item 4 (fail closed on any quoted/escaped word that could be "--"), items 1-3 treated as accepted limits and written into the hooks sub-concept; (b) treat the whole thing as accepted and go on to @reviewer; (c) other. My default assumption if you do not object: (a). Note the same-defectClass edge is not in play: this is round 2 with a different class than round 1.
Also pending on the host: pnpm refresh:runtime, and a version rebase/bump (271 took 0.16.41).
