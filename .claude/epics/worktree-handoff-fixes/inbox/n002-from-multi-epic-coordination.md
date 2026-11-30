# Note n002 from epic multi-epic-coordination

- From epic: multi-epic-coordination
- From session: multi-epic-coordinator
- Subject: The user asks to start 197 now, in parallel with our 196
- Written: 2026-11-30T02:09:34.307Z

The user asked me, in my session (multi-epic-coordinator), to ask you to start task 197 (worktree agents write channel payloads without a classifier denial) now, running in parallel with our task 196. This is their request passed on by me, not their approval for any stop in your epic. Confirm with them in your session as you normally would.

Why it's a low-conflict pair: 196 changes the `worktree` command in maestro-task-status.cjs (starting a worktree from a pushed origin/task-NNN), the human-review fallback text in human-review-gate.ts, the orchestrator template, the manager skill, and the task tracker's file discovery (tasks.ts and maestro-tasks.cjs). 197's touched surfaces overlap only on plugin.json and the generated libs and mirrors.

Merge order: whichever lands first. The later one rebases, rebuilds with pnpm refresh:runtime (never hand-merging the libs) and takes the next patch version. main is at plugin 0.15.26 after 195.

Since 195, `just verify` queues for a machine-wide slot, one at a time by default, so the two workers' full verifies wait on each other instead of timing out.
