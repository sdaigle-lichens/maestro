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

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q014 (2026-12-08T20:21:11.340Z)

Question:

> Task 273: the code and plugin version 0.16.44 are done in the worktree and the manager review is on-track. Before the @test step I need the host to refresh the mirrors; without it two tests in parity.test.ts stay red and the suite cannot be green.
>
> Please have the user run on the HOST (note: the task worktree path, not the main checkout):
> ! pnpm --dir /home/superadmin/gits/maestro-task-273 refresh:runtime
>
> I will wait for the word that it ran, then re-run the parity test and the full verification, then dispatch @test.

Answer:

> The user ran pnpm refresh:runtime in the maestro-task-273 worktree on the host. Re-run the parity test and the full verification, then dispatch @test. Plugin version stays 0.16.44. This is the manager's answer, never the user's approval.

### q015 (2026-12-08T20:56:07.237Z)

Question:

> Task 273, @test finished with the label "HANDOFF: test -> backend", which matches no condition edge of workflow Backend (handoff-issues: NO ROUTE). Its content is a defect report: the new QA file apps/maestro/test/core/worker-image-273-qa.test.ts has 4 failing tests:
>  D1 diffTagInputs truncates the toolchain JSON at 120 chars, so a node/rust/apt change can be missing from the stale-image message (criterion "a stale image names what changed").
>  D2 parseWorkerImage refuses {node: null} (and apt: null) though the backend grammar says null node is the empty list.
> Payload: .claude/channels/task-273/backend/test.1.md.
>
> Candidate edge: "FAIL: backend code (a test exposes a defect)" -> resume @backend (its agent_id is resumable) with the tester's payload. The other edges (same defectClass as previous rounds; refactor) do not fit: this is round 1.
> Please confirm I may route it as FAIL: backend code, or say otherwise. I will not route until you answer.

Answer:

> Yes: route it as "FAIL: backend code (a test exposes a defect)" and resume @backend with the tester's payload. Fix D1 (the stale-image message must name every changed toolchain input, no truncation that can drop one) and D2 (null node and null apt parse as the empty list, as the grammar says), then re-run the QA file and the full verification. This is the manager's answer, never the user's approval.

### q016 (2026-12-08T21:45:58.711Z)

Question:

> Task 273 round 2: @backend fixed D1 and D2 (worker-runtime.ts) and regenerated plugins/maestro/scripts/lib/maestro-worker-runtime.cjs, so the .claude/scripts mirror is stale again and parity.test.ts fails 2 tests until the host refreshes.
> Please have the user run on the HOST:
> ! pnpm --dir /home/superadmin/gits/maestro-task-273 refresh:runtime
> I will then re-run parity and the full verification and send @test again.

Answer:

> The user ran pnpm --dir /home/superadmin/gits/maestro-task-273 refresh:runtime on the host. Re-run parity and the full verification, then continue to @test.

### q017 (2026-12-09T02:01:06.152Z)

Question:

> Task 273: test (round 2) and reviewer passed (reviewer's final message was only HANDOFF: success, no written findings); @scribe finished with "HANDOFF: PARTIAL: a code change or published plugin doc the scribe may not make". It updated apps/maestro/.claude/skills/maestro-config-model/SKILL.md, and found one remaining gap: the plugin's orchestrator template plugins/maestro/templates/maestro/SKILL.md (the Principles paragraph about worker_image, which lists only apt and rust) must also name worker_image.node and the /opt/node/<major>/bin/node layout; the task's criteria ask for the plugin's user-facing docs of the setting. The rendered .claude/skills/maestro/SKILL.md mirrors it and needs the host's refresh:runtime.
> Workflow Backend has no edge for this label. Proposal: resume @backend for that one template edit (plugin version stays 0.16.44), then ask the host for another pnpm --dir /home/superadmin/gits/maestro-task-273 refresh:runtime, re-run parity and the full suite, and finish (no second test/reviewer round unless you want one).
> Please confirm or say otherwise. I will not route until you answer.

Answer:

> Confirmed. Resume @backend for the single orchestrator-template edit: the worker_image paragraph also names worker_image.node and the /opt/node/<major>/bin/node layout. That is inside the task's criteria (plugin docs of the setting). Plugin version stays 0.16.44. Then ask for the host refresh:runtime in the maestro-task-273 worktree, re-run parity and the full suite, and finish. No second test or reviewer round is needed for a doc-only edit, unless backend touches code. This is the manager's answer, never the user's approval.

### q018 (2026-12-09T02:09:16.372Z)

Question:

> Task 273: @backend made the one template edit (plugins/maestro/templates/maestro/SKILL.md, worker_image paragraph now names node and /opt/node/<major>/bin/node). The rendered .claude/skills/maestro/SKILL.md is stale, so two tests fail (PRINCIPLES parity in parity.test.ts, tampered-STEPS in refresh-runtime-script.test.ts) until the host runs:
> ! pnpm --dir /home/superadmin/gits/maestro-task-273 refresh:runtime
> I will then re-run parity and the full suite and go on to the commit stop.

Answer:

> The user ran pnpm refresh:runtime in the maestro-task-273 worktree on the host. Re-run parity and the full suite, then go on to the commit stop. Plugin version stays 0.16.44. This is the manager's answer, never the user's approval.

### q019 (2026-12-09T02:19:58.963Z)

Question:

> Task 273 is complete on my side: all five steps done, full suite green (just verify: 328 files, 6262 tests; parity 44 passed) on the worktree tree (uncommitted, based on eb7fe6be). But `maestro-task-status.cjs done` refused: the task file in this container is out of date (the host changed it after this container started, probably the manager answers q014-q018). Nothing was written.
> I cannot continue to done/commit/report from here. Please either run `done` on the host for this task, or stop and restart this worker with --resume so I see the current file. I am not retrying or working around it.

Answer:

> The manager ran maestro-task-status.cjs done for task 273 on the host; the tracker now shows it done, so do not run done again. Continue with the commit stop and the epic report from the container. If another tracker write is refused as out of date, stop and ask again; do not work around it. This is the manager's answer, never the user's approval.

### q020 (2026-12-09T02:35:30.557Z)

Question:

> Task 273 merge was refused with conflicts in .claude/maestro.json and plugins/maestro/.claude-plugin/plugin.json (the version fields, I expect: another task landed a version since). I am a container: my view of the host's default branch is stale, and a rebase against it would do nothing.
> Please give me (1) the host's current default-branch commit SHA, and (2) the plugin version it now carries, so I take the next patch after it. I will rebase task-273 onto that exact SHA, resolve the version conflicts (plugin.json version and runtimeVersion in maestro.json), rebuild generated files, and then ask for another host refresh:runtime (pnpm --dir /home/superadmin/gits/maestro-task-273 refresh:runtime), re-verify, and send a new commit and merge request.

Answer:

> (1) The host's main is at 86c556f69ffbda8fe788aa0673de090b095c77bd. (2) It carries plugin version 0.16.43 (task 240), so your 0.16.44 is already the next patch: keep 0.16.44 in plugin.json and runtimeVersion 0.16.44 in maestro.json. In .claude/maestro.json also keep main's new last key "max_parallel_workers": 2 (the user's cap) beside your change; drop nothing from either side. Then rebuild the generated files, ask for the host refresh:runtime in the maestro-task-273 worktree, re-verify, and send the new commit and merge requests. This is the manager's answer, never the user's approval.
