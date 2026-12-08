# The Docker worker image provides git 2.42 or later and the extra node versions a project declares, so a project's suite can be green in the container

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Reported by code-graph after its first Docker-worker run (tasks 096 and 097, 2026-12-07). The worker image's git is 2.39.5, the version Debian bookworm ships (the base image is node:22-bookworm-slim), so it has no `git worktree add --orphan`. The image also has only one node on PATH. As a result 3 to 4 of code-graph's tests always fail in the container, every Docker worker's suite is red or only partly run, and every commit and merge stop goes to the user. The manager skill's rule stays: a red or partial suite always goes to the user, and maestro does not add a way to declare known container-only failures (decided 2026-12-08 with the user). So fix the environment instead. (1) git: the image gets git 2.42 or later. First check which source provides it: bookworm-backports (assumed, unverified, that it carries 2.42 or later) or moving the base image to Debian trixie (node:22-trixie-slim, assumed to exist and to ship a newer git; verify). Choose one, and record which and why in the task notes. A base-image change must keep everything tasks 179, 216, 261 and 262 put in the image working (python3, git identity, the claude CLI, just 1.46 or later, the project's extra apt packages and Rust). (2) node: extend the project's `worker_image` setting in .claude/maestro.json (task 262's single reader, `apt` and `rust` today) with an optional list of extra node major versions. The image installs each one beside the default node, which stays first on PATH. Name how a test or script reaches an extra version (for example a fixed path per version) and document it. A malformed entry is refused with the fix, like the other keys, and never reaches the Dockerfile. Find out from code-graph's tests why they need a second node (code-graph repository at /home/superadmin/gits/code-graph, read only) and confirm the chosen layout serves them. The image tag must change when these inputs change, so a stale image names what changed, as today. (3) The missing graph.db in a fresh worktree is code-graph's own to fix (its tests should create it), not this task's: record it in the done report as a follow-up for code-graph. Includes code in the worker image builder and the worker_image reader, user-facing messages in source code, tests, a real image build proving the git version and an extra node (a check that needs Docker is handed to the user on the host, as in 262), the docs describing the image and the worker_image setting (maestro-architecture and the plugin's user-facing docs for the setting), a patch bump of the maestro plugin, regenerated libs, refresh:runtime mirrors and the parity test.

## Acceptance criteria

- [ ] The source of git 2.42 or later (bookworm-backports or a trixie base) is checked, not assumed, and the choice and its reason are in the task notes
- [ ] A built worker image reports git 2.42 or later, and `git worktree add --orphan` works in it (a real image build, run on the host by the user if the sandbox cannot)
- [ ] Everything the image already provided still works after the change: python3, git identity, the claude CLI, just 1.46 or later, extra apt packages and Rust from worker_image
- [ ] worker_image accepts an optional list of extra node major versions; each is installed beside the default node, the default stays first on PATH, and the way to reach each version is documented
- [ ] A malformed node entry is refused with a message naming the fix and never reaches the Dockerfile (tests)
- [ ] Changing the git source or the node list changes the image tag, and a stale image names what changed
- [ ] Why code-graph's tests need a second node is recorded, and the chosen layout serves them
- [ ] The missing graph.db in a fresh worktree is recorded in the done report as a follow-up for code-graph
- [ ] Plugin version patch bump, libs regenerated, refresh:runtime mirrors current, parity test passes, full suite green

## Touched surfaces

- apps/maestro/src/core/worker-runtime.ts (BASE_IMAGE, Dockerfile builder, worker_image reader, image tag inputs)
- apps/maestro/test/core/worker-runtime*.test.ts
- plugins/maestro/scripts/lib/maestro-worker-runtime.cjs and .claude/scripts mirror (generated)
- .claude/skills/maestro-architecture/SKILL.md and the plugin docs describing worker_image
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- parallel OK with 256 (also worker-runtime.ts, libs, plugin.json): whichever merges second rebases

## Blocked by

None — can start immediately
