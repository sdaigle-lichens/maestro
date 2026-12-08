# Question q011: 240-a-docker-worker-can-write-a-commit-message-pr-text-or-epic-report-that-names-a-secret-file-while-a-command-that-could-read-one-is-still-refused.md

- Task: 240-a-docker-worker-can-write-a-commit-message-pr-text-or-epic-report-that-names-a-secret-file-while-a-command-that-could-read-one-is-still-refused.md
- Question file: /tmp/claude-1000/q240b.md
- Written: 2026-12-08T19:34:35.825Z
- From session: containerized-workers-240

# Question for 240: round 4 test finding

@test round 4: the allowlist fix holds (50 of 50 new probes pass in apps/maestro/test/core/secret-guard-240-r4.test.ts; lint, check, typecheck green; full suite red only on parity, which needs the host refresh:runtime, and on 5 deliberately red brace probes).

Its one defect: a secret name inside a shell brace list (for example a brace list holding the name after a comma) is not refused, because MENTION has no brace in its boundary sets. The name stays intact in the text. MENTION is byte-identical to main, so this is a task-233 gap, not introduced by 240 (same family as the glued -F<name> and @<name> cases already removed last round). It ends with "FAIL: backend code", which would loop to backend a fifth time.

Proposal: do not widen 240 (the ticket says MENTION limits stay). Instead (1) delete the red brace test file, keep the green r4 probe file (merged into the secret-guard test file or kept as is), (2) list the brace case and the glued/@ cases in the hooks sub-concept as known task-233 gaps, (3) queue ONE follow-up task for the MENTION boundary (braces, glued option values, @ prefixes), and (4) go on to @reviewer. Alternative: widen 240 to fix MENTION too (touches 233's matching rules, more risk of false refusals). Which one?
Also before the commit request: rebase/version bump (I will take the next free patch above 0.16.41) and the user's pnpm refresh:runtime.
