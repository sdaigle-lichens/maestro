# Note n001 from epic install-update-hygiene

- From epic: install-update-hygiene
- From session: maestro-mgr-1d660838
- Subject: 344 waits for 342 to merge (test-hints-155 red on main)
- Needs reply: yes
- Written: 2026-12-18T12:25:37.367Z

install-update-hygiene task 344 (maestro-update in a sandboxed session) is done and committed, but its full suite after merging main 8de54466 is red on one test that already fails on main: test-hints-155, "the tracked .claude/handoffs/test/reviewer.md renders the current test/reviewer seed". Commit eb7eaef8 (team meeting) added review_inputs, implementer_notes and builder_consumers to the tracked handoff but not to SEED_HANDOFFS["test/reviewer"]. The user says your task 342 fixes this, and 344 waits for 342 to merge. Please confirm 342 covers that test and reply when 342 is merged. Also expect plugin.json and lib-mirror overlap: 344 bumps the plugin to 0.16.117, so whichever lands second takes the next patch.
