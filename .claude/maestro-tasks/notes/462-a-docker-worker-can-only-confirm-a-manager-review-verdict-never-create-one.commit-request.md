# Commit request: 462 on task-462 (HEAD 6848f314, uncommitted)

## Proposed message
```
feat(maestro): a Docker worker only confirms a manager review verdict, never creates one (462)

Every container call of review-verdict now confirms the verdict the host
recorded for the latest review request, with its note. With none recorded
it refuses without writing the epic state or a verdict file, whether the
container's view is fresh or stale. A passed verdict that differs from the
recorded raw verdict is reported. The refusal, reviewDeliveryWords'
container branch, CONTAINER_REQUEST and CONTAINER_VERDICT share the verdict
line's wording (manager-review-label.ts). relay-338-hooks (b) is reversed
on purpose. docker-workers.md says the task file must be committed on the
default branch before the launch. Plugin bumped to 0.16.199.
```

## Files (22, staged by path)
- Source: apps/maestro/src/core/epics.ts, apps/maestro/src/core/manager-review-label.ts (the shared label module), apps/maestro/src/core/stop-instructions.ts, apps/maestro/src/core/worker-delivery.ts
- Plugin: plugins/maestro/scripts/maestro-epic.cjs; regenerated plugins/maestro/scripts/lib/{maestro-epic,maestro-session,maestro-stop-instructions}.cjs; plugins/maestro/.claude-plugin/plugin.json (0.16.198 -> 0.16.199); plugins/maestro/skills/maestro-manager/references/docker-workers.md
- Mirrors: .claude/scripts/maestro-epic.cjs and .claude/scripts/lib/{maestro-epic,maestro-session,maestro-stop-instructions}.cjs
- Version restamps only (the reviewer and cold reviewer checked: 0.16.198 -> 0.16.199): .claude/agent-forks.json, .claude/maestro.json
- Tests: apps/maestro/test/core/container-verdict-462.test.ts (new), relay-338-hooks.test.ts, stop-instructions-373.test.ts
- Skill docs: .claude/skills/maestro-architecture/sub-concepts/review-gate.md, .claude/skills/task-queue/SKILL.md, .claude/skills/workers-and-landing/SKILL.md (a file-table row for manager-review-label.ts)

## Needs the user (manager_approval rule 3)
It changes skills (.claude/skills/**) and settings (.claude/maestro.json, a version restamp only), so this commit needs the user's answer, not only the manager's record.

## Verified
Tree c7cd2e72 (HEAD 6848f314 + the working tree, before the scribe's doc-only edits): just affected-tests 7229 passed, 0 failed, 9 skipped; just typecheck, lint and check pass; parity 44/44. After the scribe's edits the reviewer reran typecheck, check and lint (all ok). Cold review and final review: SUCCESS. Full verification left to the landing (the tested run of the merge turn).
