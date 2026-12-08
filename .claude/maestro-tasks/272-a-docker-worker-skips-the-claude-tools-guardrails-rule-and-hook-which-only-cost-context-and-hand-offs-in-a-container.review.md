## Goal
A Docker worker skips the claude-tools guardrails rule (managed settings claudeMdExcludes) and its hook (CLAUDE_GUARDRAILS=off in docker run args). Host sessions unchanged.

## Deviations
None from the ticket. claude-tools 0.11.4 could not be confirmed shipped from inside the container; relying on the manager direction. claudeMdExcludes in a container is doc-based only, not yet proven live.

## Decisions
- New GUARDRAILS_RULE_EXCLUDE constant feeds managedSettingsJson(); the image tag already hashes that output, so it changes.
- Prepare and install steps unchanged: they do not run Claude.
- Deny rules and the sandbox switch are untouched.

## Touches
- apps/maestro/src/core/worker-runtime.ts (managedSettingsJson, workerRunArgs)
- apps/maestro/test/core/worker-runtime.test.ts
- plugins/maestro/scripts/lib/maestro-worker-runtime.cjs (generated)
- plugins/maestro/.claude-plugin/plugin.json (0.16.41 to 0.16.42)
- .claude/skills/maestro-architecture/sub-concepts/hooks.md

## Sibling impact
Tasks 256, 271 and 273 also touch worker-runtime.ts, the libs and plugin.json; whichever merges later rebases.

## Questions
None. Host will need refresh:runtime and the live /memory and hook checks.

## Verified
Verified on base commit e4838e68 plus the uncommitted task changes after the host ran refresh:runtime. just verify exit 0: lint, check, typecheck green; unit tests 6247 total = 6227 passed + 14 expected fail + 6 skipped (none failing); parity.test.ts 44 of 44 passed. Host-only checks still to run (Docker unavailable): /memory in a worker lacks the guardrails rule; a settings.json-registered guardrails hook whose copy has the CLAUDE_GUARDRAILS switch refuses nothing.

## Proposed commit
Message: feat(workers): a Docker worker skips the guardrails rule and hook (task 272)
Files: .claude/maestro.json (runtimeVersion), .claude/scripts/lib/maestro-worker-runtime.cjs (mirror), .claude/skills/maestro-architecture/sub-concepts/hooks.md, .claude/skills/task-queue/sub-concepts/epics.md, apps/maestro/src/core/worker-runtime.ts, apps/maestro/test/core/worker-runtime.test.ts, plugins/maestro/.claude-plugin/plugin.json (0.16.42), plugins/maestro/scripts/lib/maestro-worker-runtime.cjs.

## Merge plan
Commit 51676f99a436aedc4476f464b12a3bcd11dc4f6e on task-272 (committed with the recorded approval). The merge runs on the host:
! CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge '272-a-docker-worker-skips-the-claude-tools-guardrails-rule-and-hook-which-only-cost-context-and-hand-offs-in-a-container.md'
Rebase and version bump are left to the host merge (containerized worker). Siblings 256, 271 and 273 touch the same files, so the later merge rebases; 0.16.42 is right unless task 240 merges first.
