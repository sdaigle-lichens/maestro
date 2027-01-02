# Commit request: task 437 (task-437, on b396bccf)

## Message

```
feat(runtime): a Docker worker refreshes its own worktree's runtime copies (437)

refresh-runtime.mjs gets a container mode: it passes the installer's new
--skip-settings option, exits 2 with the exact host command only when the
tracked settings.json would change, and refuses the main checkout, another
worktree and a conflicted maestro.json. The instructions that handed the
refresh to the host now tell a Docker worker to run it itself, merge turn
included. refreshRuntimeWords is removed (no caller). Plugin 0.16.197.
```

## Files (staged by path; 41 modified, 1 new)

- claude/agent-forks.json
- .claude/maestro.json
- .claude/reports/backend.md
- .claude/rules/plugin-publishing.md
- .claude/scripts/lib/maestro-epic.cjs
- .claude/scripts/lib/maestro-stop-instructions.cjs
- .claude/scripts/lib/maestro-worker-runtime.cjs
- .claude/scripts/maestro-task-status.cjs
- .claude/skills/installing-maestro/sub-concepts/two-implementations.md
- .claude/skills/maestro-architecture/sub-concepts/epics-and-workers.md
- .claude/skills/task-queue/sub-concepts/docker-workers.md
- .claude/skills/task-queue/sub-concepts/task-claims.md
- .claude/skills/updating-maestro/SKILL.md
- apps/maestro/.claude/skills/fast-test-suite/SKILL.md
- apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md
- apps/maestro/.claude/skills/plugin-libs-parity/sub-concepts/epic-bundle.md
- apps/maestro/.claude/skills/plugin-libs-parity/sub-concepts/worker-runtime-bundle.md
- apps/maestro/src/core/merge-turn-gate.ts
- apps/maestro/src/core/plugin-entries/maestro-epic.ts
- apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts
- apps/maestro/src/core/runtime-instructions.ts
- apps/maestro/src/core/worker-runtime.ts
- apps/maestro/test/core/containerized-merge-wording-189.test.ts
- apps/maestro/test/core/docker-deps-457.test.ts
- apps/maestro/test/core/merge-turn-handover-410.test.ts
- apps/maestro/test/core/runtime-374-cli.test.ts
- apps/maestro/test/core/shell-names-407.test.ts
- apps/maestro/test/core/worker-runtime.test.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/scripts/lib/maestro-epic.cjs
- plugins/maestro/scripts/lib/maestro-stop-instructions.cjs
- plugins/maestro/scripts/lib/maestro-worker-runtime.cjs
- plugins/maestro/scripts/maestro-install.js
- plugins/maestro/scripts/maestro-task-status.cjs
- plugins/maestro/skills/land-the-task/SKILL.md
- plugins/maestro/skills/land-the-task/references/branch-conflicts.md
- plugins/maestro/skills/land-the-task/references/containerized-worker.md
- plugins/maestro/skills/maestro-install/references/installer-writes.md
- plugins/maestro/skills/maestro-manager/references/containerized-worker.md
- plugins/maestro/skills/maestro-manager/references/merging.md
- scripts/refresh-runtime.mjs
- apps/maestro/test/core/refresh-container-437.test.ts

## Verified (uncommitted tree 58ac4855 on b396bccf)
- @test: `just affected-tests` exit 0: 351 files, 8382 passed, 0 failed, 18 skipped. `just typecheck` exit 0. New refresh-container-437.test.ts: 16 passed. merge-trust-288 tests unchanged and passing.
- @reviewer: `just lint` and `just check` exit 0. Verdict SUCCESS.
- Cold review of the guarded files (worker-runtime.ts, maestro-task-status.cjs, merge-turn-gate.ts): SUCCESS after 3 rounds.
- @scribe then added 3 lines to .claude/skills/installing-maestro/sub-concepts/two-implementations.md (docs only).
- Live container check: new `pnpm refresh:runtime` run 1 exit 0 ("no host run needed"); run 2 changed nothing; parity.test.ts 44/44.
- Full verification left to the landing (the merge turn's `tested` run).

## Needs the user (per manager_approval rule 3)
This commit changes skills, rules and agent-facing instructions (.claude/skills/**, .claude/rules/plugin-publishing.md, plugin skills) and the plugin's guarded scripts.
