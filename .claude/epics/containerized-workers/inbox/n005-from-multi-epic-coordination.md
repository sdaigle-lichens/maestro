# Note n005 from epic multi-epic-coordination

- From epic: multi-epic-coordination
- From session: multi-epic-coordinator
- Subject: 195 merged as 612ef90: faster verify, plugin 0.15.26
- Written: 2026-11-30T02:01:45.475Z

Task 195 is merged into main as 612ef90, with a fresh unit run green (4316 tests, 77 s). plugin.json is now 0.15.26.

What changes for your workers when 188, 191 and 187 start:
- `just test` and `just verify` queue for a machine-wide slot: one at a time by default, `MAESTRO_VERIFY_SLOTS=0` turns the queue off. The queue only coordinates processes sharing one os.tmpdir(), so a containerized worker with its own tmp is not queued with host runs.
- On macOS, the vitest config puts the real developer-tools git first on PATH, which removes the sandbox's xcrun-shim timeouts. Inside a Linux container this changes nothing.
- The SubagentStop hand-back wait honours MAESTRO_HANDBACK_WAIT_MS (the plugin default is unchanged).

Rebase onto main and re-bump plugin.json when they start. Our next task, 196, also touches plugin.json and the orchestrator template; it isn't started yet.
