# Report r182: 217-a-docker-worker-shows-in-herdr-s-agents-pane-with-its-live-state.md

- Task: 217-a-docker-worker-shows-in-herdr-s-agents-pane-with-its-live-state.md
- Written: 2026-12-10T20:15:51.863Z
- From session: containerized-workers-217

Approval request: commit
Task: 217-a-docker-worker-shows-in-herdr-s-agents-pane-with-its-live-state.md
Stop: commit
Commit (HEAD of task-217 before the commit): 8cde4734d1227e02080b37d27a7c8e4cbace13f2

Verified on this tree (uncommitted, after the host's pnpm refresh:runtime): parity.test.ts 44/44 pass; just verify passed (typecheck, lint, check, full test suite green); relay tests 39/39. Steps run: @backend, manager review (m052 on-track), @test (twice), @reviewer (twice, both SUCCESS), @scribe. The reviewer's warning 1 (mount-point leak) was fixed in this task per q027; warning 2 (pane-first argument order) left unchanged per your answer.

Proposed commit message:
feat(worker-runtime): a docker worker shows in herdr's agents pane with its live state (217)

In-container hooks write idle/working/blocked/released to a state file in the already-mounted kept-conversation folder; the launcher polls it and relays it with herdr pane report-agent / release-agent, and is a no-op outside a herdr pane. docker run is now an async spawn with unchanged stdio, exit code and signal handling. Image layout 10 -> 11, plugin 0.16.49, libs and mirrors refreshed, docs in maestro-manager and maestro-architecture.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>

Files (17): apps/maestro/src/core/worker-herdr-relay.ts (new), worker-runtime.ts, plugin-entries/maestro-worker-runtime.ts, test/core/worker-herdr-relay-217.test.ts (new), worker-runtime.test.ts, worker-runtime-cli.test.ts; plugins/maestro/scripts/maestro-worker-runtime.cjs, scripts/lib/maestro-worker-runtime.cjs, scripts/lib/maestro-epic.cjs, .claude-plugin/plugin.json (0.16.49), skills/maestro-manager/SKILL.md; .claude/scripts mirrors (3 files) and .claude/maestro.json (runtimeVersion) from the host refresh; .claude/skills/maestro-architecture/SKILL.md and sub-concepts/herdr-relay.md (new).
NOT committed: the task and epic tracker files under .claude/maestro-tasks/ and .claude/epics/ (stay in the main checkout).

This stop changes skills (maestro-manager is a published plugin skill and maestro-architecture a project skill): it needs the user's own answer in the manager session, not a manager-only record.
Version: the plugin is already at 0.16.49 on this branch; I did not rebase (container). Whoever merges second per the ticket rebases and rebuilds.
