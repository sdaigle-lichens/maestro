# Report r010: 251-the-manager-starts-ready-tasks-on-its-own-up-to-a-configurable-number-of-parallel-workers.md

- Task: 251-the-manager-starts-ready-tasks-on-its-own-up-to-a-configurable-number-of-parallel-workers.md
- Written: 2026-12-06T14:15:22.330Z
- From session: manager-worker-messaging-251

Done report for 251-the-manager-starts-ready-tasks-on-its-own-up-to-a-configurable-number-of-parallel-workers.md

Outcome: committed on task-251 as eaa755e (on top of bd13457). Implements auto_spawn_workers (default off) and max_parallel_workers (default 5, the ready cap when --cap is not given; --cap wins), both editable on the /maestro page (Worker spawning card), with the manager skill text, tests, generated libs and mirrors, concept-skill docs, and plugin version 0.16.22.

Verified: commit eaa755e carries exactly the tree @test verified (just verify exit 0: 300 files, 5949 passed, 14 expected fail, 6 skipped; parity test 44/44); the commit changed no file after that run. Full suite green on it. I did not re-run verify after the commit.

Findings: the plugins/maestro/skills/to-maestro-tasks/SKILL.md wording change I saw in the worktree before the commit was not part of this task and is not in the commit; it was gone from the worktree status right after. DEFAULT_SPAWN_CAP in epics.ts is now a redundant alias (harmless). The /maestro card is tested at source level only (no jsdom).

Post-mortem notes: the @backend step first ended without a valid HANDOFF label because esbuild in the container is darwin-arm64; the user ran pnpm refresh:runtime on the host. Agents also could not write channel files, so the orchestrator wrote them.

Suggested ticket changes: none.

Next: waiting for the host main SHA after 248 merges; I will rebase onto it, bump to 0.16.23, refresh/verify, then send the merge request.
