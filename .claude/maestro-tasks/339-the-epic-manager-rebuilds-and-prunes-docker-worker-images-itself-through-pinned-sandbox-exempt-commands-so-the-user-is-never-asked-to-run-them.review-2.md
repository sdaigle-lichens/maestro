# Task 339 — manager review (direction), Round 2

Round 2. Redirect m081, as recorded in the task file's `## Manager direction`:

1. **"Uncommitted image input: refuse. Keep the refusal as built."** → Kept as built. No change.
2. **"Tools found through PATH: refuse a writable location … same writable-roots check … Add a test for each refused tool."** → The new `pinnedToolCheck` (protected-plugin.ts) runs before the exempt image or prune run spawns anything. It looks up docker, git, node and claude through PATH, plus the running node, and follows links to the real path. If that real path is inside a session-writable folder, it refuses and names the tool, its path and its real path, using the same writable-roots check as the plugin-folder and DOCKER_CONFIG refusals. When it passes, the run keeps only PATH entries that are absolute and outside those folders, so a tool planted in one later is never found. Hand-checked with a fake docker, git and claude first on PATH: each was refused by name. **One test per refused tool is the @test step's job, next on the path** (the backend role doesn't write tests); it is in the test handoff.
3. **"Local-directory marketplace: make it work … from the protected plugin cache copy … never from the marketplace's source folder."** → When a directory marketplace's source folder is session-writable, the build marks it to be built from the cache. The build context then gets a generated marketplace manifest (`cacheMarketplaceJson`) and each of that marketplace's plugins, copied from its installed cache folder. The source folder is never read. Checked in a throwaway HOME with Claude Code 2.1.352: `claude plugin validate` passed with one warning (no description), and `marketplace add` plus `install` loaded the plugin. Caveats, stated rather than hidden:
   - No real Docker build ran, because Docker isn't available in this container.
   - The image tag doesn't include a marketplace's content, so a plain `!` build of the same tag carries the full source folder instead of the cache copies.
   - A cache-built marketplace with no installed plugin is refused, with the reason given.
   - A writable non-directory marketplace is still refused, as before.

## Touches (round 2)
apps/maestro/src/core/protected-plugin.ts, worker-runtime.ts, plugin-entries/maestro-worker-runtime.ts, maestro-skill-availability.ts; plugins/maestro/scripts/maestro-worker-runtime.cjs and the rebuilt libs; the maestro-manager skill; the workers-and-landing skill and its container.md; guard-design row 37.

## Questions
None.


## Proposed commit (commit stop)

Commit on `task-339` (base 2e204683). It stages exactly these 34 paths:
- .claude/maestro.json
- .claude/scripts/lib/maestro-epic.cjs
- .claude/scripts/lib/maestro-skill-availability.cjs
- .claude/scripts/lib/maestro-worker-runtime.cjs
- .claude/scripts/maestro-epic.cjs
- .claude/scripts/maestro-task-status.cjs
- .claude/scripts/maestro-worker-runtime.cjs
- .claude/skills/guard-design/SKILL.md
- .claude/skills/workers-and-landing/SKILL.md
- .claude/skills/workers-and-landing/sub-concepts/container.md
- apps/maestro/src/core/plugin-entries/maestro-epic.ts
- apps/maestro/src/core/plugin-entries/maestro-skill-availability.ts
- apps/maestro/src/core/plugin-entries/maestro-worker-runtime.ts
- apps/maestro/src/core/protected-plugin.ts
- apps/maestro/src/core/worker-runtime.ts
- apps/maestro/test/core/protected-copy-floor-319.test.ts
- apps/maestro/test/core/sandbox-allow-script.test.ts
- plugins/maestro/.claude-plugin/plugin.json
- plugins/maestro/scripts/lib/maestro-epic.cjs
- plugins/maestro/scripts/lib/maestro-skill-availability.cjs
- plugins/maestro/scripts/lib/maestro-worker-runtime.cjs
- plugins/maestro/scripts/maestro-epic.cjs
- plugins/maestro/scripts/maestro-sandbox-allow.cjs
- plugins/maestro/scripts/maestro-task-status.cjs
- plugins/maestro/scripts/maestro-worker-runtime.cjs
- plugins/maestro/skills/maestro-install/references/sandbox.md
- plugins/maestro/skills/maestro-manager/SKILL.md
- scribe-output/guard-design.ast.json
- scribe-output/workers-and-landing.ast.json
- apps/maestro/src/core/worker-image-inputs.ts
- apps/maestro/test/core/finish-worker-339.test.ts
- apps/maestro/test/core/pinned-image-prune-339.test.ts
- apps/maestro/test/core/pinned-tools-339.test.ts
- apps/maestro/test/core/worker-build-context-339.test.ts

Message:
```
feat(maestro): the epic manager rebuilds and prunes worker images through pinned exempt commands (339)

Two new pinned sandbox-exempt forms, maestro-worker-runtime.cjs --project <main>
image and prune, are written into the sandbox exclusions like docker-merge and
finish-worker, and refuse outside the main checkout. The image build refuses
uncommitted worker_image keys or Dockerfile fragment, refuses a docker, git,
node or claude whose real path is in a sandbox-writable folder, and builds a
writable local-directory marketplace from the protected plugin cache copy. The
prune keeps its labelled-only, in-use-safe rules. A launch names a missing or
stale image and the pinned form. The sandboxed finish-worker no longer starts
git worktree remove when .git/worktrees is read-only; the exempt form treats an
OS-junk-only task folder as missing. Manager skill, sandbox reference and the
workers-and-landing and guard-design skills updated. Plugin 0.16.108.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

Left out on purpose: `.claude/settings.json`. The host refresh put the ~200 lines of Maestro hooks back into it, and task 290 removed those deliberately so the hooks run only from the protected plugin. The likely cause is that this task raises the protected-copy minimum to 0.16.108, so the installed 0.16.106 plugin no longer counts as protected until it is updated. The parity test still passes with the file restored.

Merge note: this branch changes host-run files (`.claude/scripts/**`, `.claude/skills/**`, `.claude/maestro.json` runtimeVersion), so the merge needs the user's recorded answer (host-run-change).

## Verified
- Working tree on top of 2e204683, after the host's `refresh:runtime`: parity plus 8 affected test files, 9 files and 222 tests passed. Parity alone again after restoring settings.json: 44/44 passed. Earlier, from @test and @reviewer: 9 affected files, 266/266 passed; typecheck, eslint and prettier clean.
- Full verification left to the landing (the `tested` run in the merge turn).


## Merge turn: commit stop for a3194bf0

The manager handed over 2e204683 for the merge turn. That is this branch's own base, so `git merge 2e204683` should be a no-op ("Already up to date"). The commit to approve is the task commit a3194bf0, already approved above as the working tree on 2e204683 (same 34 files, same message). After this approval: merge 2e204683, run `tested --base 2e204683` (the full verification), then ask for the merge approval.


## Merge stop for a3194bf0

The handed commit 2e204683 merged with no change ("Already up to date"). `tested --base 2e204683` ran `pnpm verify` on a3194bf0: **VERIFY PASSED, full verification green on it** (log: .claude/logs/verify-20261217T195544.log), recorded GREEN.

**Merge plan:** the host runs the docker-merge exclusion (`node .claude/scripts/maestro-task-status.cjs excluded docker-merge '339-the-epic-manager-rebuilds-and-prunes-docker-worker-images-itself-through-pinned-sandbox-exempt-commands-so-the-user-is-never-asked-to-run-them.md'` in the main checkout), which merges task-339 into the default branch with --no-ff, git only. This branch changes host-run files (`.claude/scripts/**`, `.claude/skills/**`, `.claude/maestro.json` runtimeVersion), so it needs the user's recorded answer (host-run-change). `.claude/settings.json` is not in the branch.
