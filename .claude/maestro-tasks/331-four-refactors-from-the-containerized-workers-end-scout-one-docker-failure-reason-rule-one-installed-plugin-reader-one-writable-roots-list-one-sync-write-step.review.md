# Manager review brief — task 331 (round 1)

## Goal
Four scout refactors (docker failure reason, installed-plugin reader, writable-roots list, sync write step) plus items 5 (merge ignored-paths check skips OS junk files) and 6 (exempt finish-worker prunes a stale worktree entry at the task's expected path).

## Deviations
- No scout claim was found wrong; all six items were implemented.
- Item 2 goes a little wider: `manager-channels.ts` `installedMaestroMarketplace` (a third reader of installed_plugins.json the scout didn't name) now uses the same shared parser too.
- Item 3 makes `protectedPluginCopy` slightly stricter: it now also counts `/tmp/claude-<uid>` and resolves the parent folder's real path. It refuses more, never less.
- Item 1: a failed removal with empty stderr now gives `exit <N>` instead of an empty reason.
- The tests are not written yet. @backend may not write tests, so they go to @test next (PARTIAL edge).

## Decisions
- **Docker reason rule:** drop docker's `See 'docker … --help'.` hint lines, then take the last line containing "error", else the last line, else `exit <status>`. Why: docker and compose print warnings and progress first and the error they stop on last, then the CLI adds a usage hint, so neither the first line nor the plain last line is reliable.
- **Two roots kept on purpose (item 2), with a comment at both readers:** the approval guard reads only `~/.claude` because it trusts whatever folder the record names, and `CLAUDE_CONFIG_DIR` could point at a folder a session can write. With the variable pointing elsewhere, the guard finds no entry: a false refusal, never a false trust. `protected-plugin` follows `CLAUDE_CONFIG_DIR` because it trusts a copy only after checking that no writable folder holds it. Only the parsing is shared. Keys that don't parse cleanly (`maestro`, `maestro@a@b`) are now ignored, so the guards refuse more, never less.
- **Item 5:** the check skips only files named exactly `.DS_Store`, `Thumbs.db` or `desktop.ini`, at any depth. Folders and every other ignored file still refuse.
- **Item 6:** the stale entry is pruned only when git marks it prunable, nothing exists at the path, and the path is exactly the task's expected one. The command is `git worktree prune` (nothing forced), then a check that the entry is gone, then `git branch -d`. Limit: git has no per-entry prune, so this also removes other stale entries whose folders are already gone.

## Touches
- New: `apps/maestro/src/core/docker-reason.ts`, `apps/maestro/src/core/installed-plugins.ts`
- `apps/maestro/src/core/`: worker-prune, worker-services, approval-guard, protected-plugin, manager-channels, sync-decision, report-sync, handoff-sync, worktree-footprint
- `plugins/maestro/scripts/maestro-epic.cjs`, the rebuilt libs (maestro-epic, maestro-session, maestro-skill-availability, maestro-worker-runtime), plugin.json 0.16.106 → 0.16.107

## Sibling impact
None expected. 330 is merged and this branches from it. The `.claude/scripts` mirrors still need the host's `pnpm refresh:runtime` for this worktree.

## Questions
None.


## Commit stop (proposed)

Base: 61f4bb841bed8d630e46f89b1aff8b40e85a8fa1 (no commit on task-331 yet; this commit is the task's first).

### Proposed commit message
```
refactor(maestro): task 331 shared docker reason, installed-plugins parser, writable-roots list, sync write step

- dockerFailureReason (docker-reason.ts): one rule for which line of a failed
  docker call is the reason, used by worker-prune and worker-services
- maestroInstallEntries (installed-plugins.ts): shared installed_plugins.json
  parsing for approval-guard (~/.claude, deliberately), protected-plugin
  (CLAUDE_CONFIG_DIR) and manager-channels
- sandboxWritableRoots: one list for protectedPluginCopy and sessionWritableRoots
- trackingOf/knownTemplateHashes/writeAndRecord moved into sync-decision.ts
- merge ignored-paths check skips .DS_Store, Thumbs.db, desktop.ini
- exempt finish-worker prunes a stale worktree entry at the task's own path
- plugin 0.16.107, libs rebuilt, runtime refreshed, concept skills updated

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

### Files (git status --short)
 M .claude/maestro.json
 M .claude/scripts/lib/maestro-epic.cjs
 M .claude/scripts/lib/maestro-session.cjs
 M .claude/scripts/lib/maestro-skill-availability.cjs
 M .claude/scripts/lib/maestro-worker-runtime.cjs
 M .claude/scripts/maestro-epic.cjs
 M .claude/skills/guard-design/SKILL.md
 M .claude/skills/installing-maestro/SKILL.md
 M .claude/skills/task-queue/SKILL.md
 M .claude/skills/task-queue/sub-concepts/task-claims.md
 M .claude/skills/workers-and-landing/SKILL.md
 M apps/maestro/.claude/skills/agent-fork-sync/SKILL.md
 M apps/maestro/.claude/skills/agent-fork-sync/sub-concepts/the-shared-decision.md
 M apps/maestro/src/core/approval-guard.ts
 M apps/maestro/src/core/handoff-sync.ts
 M apps/maestro/src/core/manager-channels.ts
 M apps/maestro/src/core/protected-plugin.ts
 M apps/maestro/src/core/report-sync.ts
 M apps/maestro/src/core/sync-decision.ts
 M apps/maestro/src/core/worker-prune.ts
 M apps/maestro/src/core/worker-services.ts
 M apps/maestro/src/core/worktree-footprint.ts
 M apps/maestro/test/core/finish-worker-exempt-330.test.ts
 M apps/maestro/test/core/protected-copy-289.test.ts
 M apps/maestro/test/core/worker-prune-real-263.test.ts
 M apps/maestro/test/core/worktree-footprint-231.test.ts
 M plugins/maestro/.claude-plugin/plugin.json
 M plugins/maestro/scripts/lib/maestro-epic.cjs
 M plugins/maestro/scripts/lib/maestro-session.cjs
 M plugins/maestro/scripts/lib/maestro-skill-availability.cjs
 M plugins/maestro/scripts/lib/maestro-worker-runtime.cjs
 M plugins/maestro/scripts/maestro-epic.cjs
 M scribe-output/agent-fork-sync.ast.json
 M scribe-output/guard-design.ast.json
 M scribe-output/installing-maestro.ast.json
 M scribe-output/task-queue.ast.json
 M scribe-output/workers-and-landing.ast.json
?? apps/maestro/src/core/docker-reason.ts
?? apps/maestro/src/core/installed-plugins.ts
?? apps/maestro/test/core/docker-reason-331.test.ts
?? apps/maestro/test/core/installed-plugins-331.test.ts
## Verified
- After the host refresh:runtime: parity + the 6 changed/new test files: 7 files, 136/136 passed.
- @test: 104 affected files, 3724 passed (the only failures were the 2 parity stale-copy checks, now green after the refresh); typecheck, lint and prettier clean.
- @reviewer: 51 files, 1499 passed; typecheck and lint clean; generated-bundle freshness check passed.
- full verification left to the landing (the tested run in the merge turn).

### Needs the user (host-run change)
This branch changes files the host runs: .claude/scripts/** (refreshed mirrors), .claude/skills/** (concept skills), .claude/maestro.json (runtimeVersion only).


## Merge stop (proposed)

Merge task-331 at 7db3726d4f6a8c2e81c8e9f12d5d2b3bb5b6b491 into the default branch: it holds the task commit 1d9f8c69 plus the merge of the handed base 76f3d7c5 (clean, docs and bookkeeping only).
Verified: `tested` ran `pnpm verify` on 7db3726d4f6a8c2e81c8e9f12d5d2b3bb5b6b491: VERIFY PASSED, recorded GREEN (log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261217T191201.log). Full verification green on it.
Version: plugin.json 0.16.107; the base didn't change plugin.json, so the patch bump stands.
Host-run change: .claude/scripts/**, .claude/skills/**, .claude/maestro.json (runtimeVersion).
