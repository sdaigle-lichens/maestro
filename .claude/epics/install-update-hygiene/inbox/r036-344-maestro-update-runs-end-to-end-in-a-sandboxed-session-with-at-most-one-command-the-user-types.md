# Report r036: 344-maestro-update-runs-end-to-end-in-a-sandboxed-session-with-at-most-one-command-the-user-types.md

- Task: 344-maestro-update-runs-end-to-end-in-a-sandboxed-session-with-at-most-one-command-the-user-types.md
- Written: 2026-12-18T12:21:14.061Z
- From session: install-update-hygiene-344

Red suite in merge turn (task 344): `tested --base 8de54466` recorded RED for 44c9c722 (log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261218T122058.log).

1 failure out of 9859 tests: test/core/test-hints-155.test.ts > "the tracked .claude/handoffs/test/reviewer.md renders the current test/reviewer seed (164)". The tracked file has three extra fields (review_inputs, implementer_notes, builder_consumers) that SEED_HANDOFFS["test/reviewer"] lacks.

Cause appears to be on the default branch, not task 344: the tracked .claude/handoffs/test/reviewer.md was last changed by eb7eaef8 ("chore: team meeting setup changes and epic bookkeeping"), before this task's base, and task 344 changes neither .claude/handoffs nor the handoff seeds nor that test (diff vs 8de54466 on those paths: empty).

Route per land-the-task section 6: "already failing on the default branch" -> the user, with a proposed ticket. Proposed ticket: either update the test/reviewer seed in src/core (and its plugin copy) to carry the three fields the team meeting added, or restore the tracked .claude/handoffs/test/reviewer.md to the seed; then refresh:runtime. I fixed nothing and request no merge approval while the suite is red.
