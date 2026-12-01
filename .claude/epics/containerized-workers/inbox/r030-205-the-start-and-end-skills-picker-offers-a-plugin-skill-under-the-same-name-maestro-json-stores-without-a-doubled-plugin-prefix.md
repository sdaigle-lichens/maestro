# Report r030: 205-the-start-and-end-skills-picker-offers-a-plugin-skill-under-the-same-name-maestro-json-stores-without-a-doubled-plugin-prefix.md

- Task: 205-the-start-and-end-skills-picker-offers-a-plugin-skill-under-the-same-name-maestro-json-stores-without-a-doubled-plugin-prefix.md
- Written: 2026-12-01T15:50:26.551Z
- From session: containerized-workers-205

Outcome: task 205 done. The start/end skills picker (all five lists) now offers exactly the id discovery returns: `<plugin>:<skill>` for a plugin skill, bare for a Maestro skill, so a picked skill is stored as `code-graph:refactor-scout` or `confidence-check`. Existing entries in either form (and `maestro:<id>`) show as known; a stored doubled id shows as missing.

Commit: 35e4aad on task-205, rebased onto main 0a9d360.

Verification on 35e4aad: lint, check and typecheck pass. Unit suite: 4748 passed, 8 failed. FULL SUITE IS NOT GREEN. All 8 failures are in test/core/worker-code-mode-cli-187.test.ts, pre-existing (they fail on main too; 201 and 202 hit them; they fail where `claude` is not on PATH). The user explicitly accepted landing with them reported as pre-existing. A separate task will fix the 187 tests. A landing-192 flake (2 tests) appeared once in an earlier run and passes alone.

Findings: the new route-wiring tests assert on source text (a harmless reformat of that line would break them); SkillListsCard is not exported so no test renders the five lists; the picker's bareSkillName dedupe hides a same-named project skill after the plugin one is chosen (pre-existing, untested).

Post-mortem: none; the run was clean apart from sandbox blocks on git staging/commit/rebase in the worktree (handed to the user with `!`) and channel-file writes the orchestrator did itself.

Suggested ticket changes: a ticket for the worker-code-mode-cli-187 failures (no `claude` on PATH).
