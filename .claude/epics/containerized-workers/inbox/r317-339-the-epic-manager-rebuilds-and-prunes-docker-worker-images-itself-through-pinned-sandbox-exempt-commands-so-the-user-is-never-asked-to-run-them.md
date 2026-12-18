# Report r317: 339-the-epic-manager-rebuilds-and-prunes-docker-worker-images-itself-through-pinned-sandbox-exempt-commands-so-the-user-is-never-asked-to-run-them.md

- Task: 339-the-epic-manager-rebuilds-and-prunes-docker-worker-images-itself-through-pinned-sandbox-exempt-commands-so-the-user-is-never-asked-to-run-them.md
- Written: 2026-12-17T19:53:18.999Z
- From session: containerized-workers-339

# Task 339: done report

**Outcome:** all acceptance criteria and manager directions m081 (points 1 to 3) are met. The path was backend, manager review (round 1 redirect, round 2 on-track), test, reviewer and scribe; reviewer SUCCESS with no blockers.

**Commit:** a3194bf0 on task-339 (base 2e204683). The commit stop was approved by the user's recorded answer.

**Run on it:** after the host's `refresh:runtime`, the parity test and 8 affected test files passed (9 files, 222 tests), and parity alone passed 44/44 after restoring settings.json. Before that, @test and @reviewer ran 9 affected files, 266/266 passed, with typecheck, eslint and prettier clean. **Full verification left to the landing** (the `tested` run in the merge turn).

## Findings
- **settings.json left out on purpose.** The host refresh put back about 200 lines of Maestro hooks in `.claude/settings.json`, which task 290 removed. This task raises the protected-copy minimum to 0.16.108 and the installed plugin is 0.16.106, so until the plugin is updated the refresh treats it as unprotected and falls back to the old hooks. I restored the file before committing. After the merge and a plugin update to 0.16.108, a refresh should leave settings.json unchanged; worth checking then.
- **Security note (reviewer warning).** The pinned build still reads two toolchain hints from the working tree: `package.json` packageManager and the Playwright version. Both are checked by pattern, so nothing can be injected, but a sandboxed session can choose which published versions get installed. This is recorded in workers-and-landing/container.md. Proposed ticket: read these from the default branch's commit too.
- **Gaps (reviewer warnings, not blocking).** No direct test that a launch's missing-image message names the pinned form. `withCacheMarketplaces` is not run end to end. The refusal of a cached marketplace with no installed plugin can't be reached. No real Docker build or prune ran, because there is no Docker in the container.

## Merge
The branch changes host-run files (`.claude/scripts/**`, `.claude/skills/**`, `.claude/maestro.json` runtimeVersion), so the merge needs the user's recorded answer (host-run-change). Version rule: every change under plugins/maestro bumps plugin.json, patch. It is 0.16.108 here; if the default branch is already at or past that when the merge turn comes, the bump must move to the next patch.

## Post-mortem
None recorded. The round-1 redirect was the user deciding the three questions I raised, not a defect.

Waiting for the merge turn.
