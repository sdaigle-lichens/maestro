# Task 339 — manager review (direction), round 1

## Goal
The manager runs the worker-image rebuild and the prune in its own session, through two new pinned sandbox-exempt forms (`maestro-worker-runtime.cjs --project <main> image|prune`, Docker only). A launch says when the worker image is missing or stale before it starts. The sandboxed finish-worker no longer leaves a half-removed worktree, and the exempt finish-worker treats a task folder holding only OS junk files as missing.

## Deviations
- None from the acceptance criteria. Not exercised: Docker isn't available in the container, so no real image build or prune ran. The tests use the existing harness.
- The exempt image build refuses (the user's `!` command still works) for a plugin installed from a local-directory marketplace, which is this repo itself, and for an ignored-mode install whose untracked maestro.json sets image keys.

## Decisions
- **Security choice: refuse, don't build the committed copy.** The exempt image build refuses, naming the file, when maestro.json's worker_image keys or the Dockerfile fragment differ from the default branch's commit. The reason: a launch computes the image tag from the working tree, so building from committed text would produce a tag the launch never finds, and the manager would loop on "image missing". This is recorded in workers-and-landing and as guard-design row 37.
- The build context is a scratch folder outside every folder a session can write. The exempt build refuses DOCKER_CONFIG, a plugin, marketplace or ~/.docker folder inside a writable folder, and a link on the lock path.
- The exempt prune skips compose services and says so. When its committed-input check refuses, it keeps every image.
- A launch names the exempt build form only when that exclusion is in effect, and otherwise the plain `!` form.
- finish-worker checks that git's `.git/worktrees` entry can be written before starting `git worktree remove`. If it can't, it leaves the worktree intact and names the exempt form. The exempt form treats a folder holding only `.DS_Store`, `Thumbs.db` or `desktop.ini` as missing: it deletes those files, prunes and runs `branch -d`. Any other content still refuses.
- The minimum protected-copy version is raised to 0.16.108, and plugin.json is bumped to 0.16.108 (patch).

## Touches
apps/maestro/src/core/worker-image-inputs.ts (new), protected-plugin.ts (EXCLUDED_IDS), worker-runtime.ts, plugin-entries/maestro-worker-runtime.ts, maestro-epic.ts, maestro-skill-availability.ts; plugins/maestro/scripts/maestro-worker-runtime.cjs, maestro-epic.cjs and the rebuilt libs; the maestro-manager skill; the maestro-install sandbox reference; the workers-and-landing skill and its container sub-concept; the guard-design skill; tests protected-copy-floor-319 and sandbox-allow-script; plugin.json.

## Sibling impact
This touches the same files as 331 (protected-plugin.ts, the generated libs, the plugin version). 331 has already landed, so this merges main in its merge turn. The mirrors still need `pnpm refresh:runtime` on the host, for this worktree.

## Questions
1. Are you OK with refusing rather than building the committed copy (reason above)?
2. In the exempt image and prune runs, `docker`, `git`, `node` and `claude` are still found through PATH. Only `getconf` is called by absolute path. Is that acceptable, or do they need pinned absolute paths (a security trade-off for the user)?
3. Is it acceptable that a local-directory marketplace install (this repo) falls back to the user's `!` image command?
