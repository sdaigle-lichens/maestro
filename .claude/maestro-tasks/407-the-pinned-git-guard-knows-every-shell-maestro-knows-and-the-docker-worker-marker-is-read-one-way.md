# The pinned git guard knows every shell Maestro knows and the docker worker marker is read one way

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Two values are written out separately in several places and the copies disagree. Give each one source.

**1. Shell names (a guard gap, the important half).** In a pinned run, the git spawn planner in `protected-plugin.ts` decides from the program's name whether a call is a shell whose script must be read. Its list is `sh, bash, zsh, dash, ksh, fish`. The approval guard's list also has `mksh, lksh, oksh, pdksh, ash, yash, posh`, and the session heartbeat's has `mksh, ash, busybox`. The gap was confirmed on 2026-12-25 by calling the exported `planGitSpawn` and `shellGitPlan` judgement on plugin 0.16.158 with the script `git --git-dir=elsewhere status`: `bash -c` and `dash -c` are refused, in the argument-list form and in the shell-string form. `ash`, `mksh`, `lksh`, `yash`, `posh` and `busybox sh` get `pass` in the argument-list form and a plain `pin` in the shell-string form, so the script they carry is never read. Whether any present Maestro caller starts such a shell in a pinned run is assumed unlikely and unverified; say in the report what you find.

Make one shared set of shell names that the pinned-run planner, the approval guard, the session heartbeat and the hook proof all use. The planner's wider list of programs that run another program must include every shell in that set. `busybox` is different: it is a shell only through its applet (`busybox sh -c ...`), so the planner must read the applet's script or refuse, never pass. The heartbeat and the hook proof keep treating a `busybox` process as a shell. No guard may recognise fewer shells than it does today: a merged list is the union. Look at the interpreter patterns too (the one in the approval guard source and the one in the approval guard hook script, which mix shells with other interpreters): make them agree with the set where they mean shells, or say in the report why one stays separate.

**2. The Docker worker marker.** `MAESTRO_WORKER_RUNTIME` is compared about sixteen times. Some places trim and lowercase the value first (approval records, approval guard, hook proof, secret guard, step 1 gates, agent context injection); the others need exactly `docker` (hook arbitration, worktree dependencies, protected plugin, stop instructions, check-runtime, sandbox-allow, human review gate, approval guard hook script, task status, team meeting, agent forks, task routing). The launcher always sets exactly `docker`, so nothing misbehaves today; a value such as `Docker` would make one session count as a worker for some guards and as a host for others. Make one shared predicate with the trimmed, lowercase reading, and use it in the TypeScript core and in every plugin script that already loads a bundled lib able to export it. A script that is self-contained on purpose (the secret guard says so in its header) keeps its own copy with the same reading. The instruction texts that mention the variable do not change.

This is a code change with tests, a plugin version bump and a rebuild of the generated libs. It edits guard code: read the guard-design skill first, and update its bypass catalogue with the shell-list gap. Behaviour outside these two points does not change.

## Acceptance criteria

- [ ] A test, seen failing before the fix, shows the pinned-run planner refusing `git --git-dir=elsewhere status` inside `-c` for every shell in the shared set, in both the argument-list form and the shell-string form
- [ ] The planner reads or refuses `busybox sh -c <script>` and `busybox ash -c <script>` in both forms, and a busybox applet that is not a shell is not refused because of this change
- [ ] The pinned-run planner, the approval guard, the session heartbeat and the hook proof take their shell names from one shared set that holds every name any of them had before
- [ ] A test fails if a shell in the shared set is missing from the planner's list of programs that run another program
- [ ] One shared predicate decides whether the session is a Docker worker, and `docker`, `Docker` and ` docker ` give the same answer in the core and in the plugin scripts; unset, empty and `host` mean not a worker
- [ ] A test finds any code comparison of `MAESTRO_WORKER_RUNTIME` outside the shared predicate and a short named list of self-contained scripts
- [ ] The existing pinned-run, approval guard, hook proof, heartbeat and hook arbitration tests pass with no assertion weakened
- [ ] The guard-design bypass catalogue has an entry for the shell-list gap
- [ ] The done report says whether any present caller starts one of the missed shells in a pinned run, and names each shell or interpreter list left separate with the reason
- [ ] The plugin version has one patch bump and the generated libs and mirrors match their sources (the parity test passes after the refresh)

## Touched surfaces

- apps/maestro/src/core/protected-plugin.ts
- apps/maestro/src/core/approval-guard.ts, approval-record-files.ts
- apps/maestro/src/core/session-heartbeat.ts, worker-hook-proof.ts, hook-arbitration.ts, worktree-deps.ts, worker-runtime.ts
- apps/maestro/src/core/plugin-entries/maestro-stop-instructions.ts
- new shared helpers in apps/maestro/src/core for the shell names and the Docker worker predicate (this task owns both)
- plugins/maestro/scripts/: maestro-approval-guard.js, maestro-human-review-gate.js, maestro-check-runtime.cjs, maestro-sandbox-allow.cjs, maestro-task-status.cjs, maestro-team-meeting.cjs, maestro-agent-forks.cjs, maestro-enable-task-routing.js, maestro-step1-gates.cjs, maestro-inject-agent-context.js
- apps/maestro/test/core/ (pinned-run, guard, heartbeat, hook proof and arbitration tests)
- .claude/skills/guard-design/ (bypass catalogue, and guarded-files.txt for a new guard module)
- plugins/maestro/scripts/lib/ and the .claude/scripts mirrors (generated; the user runs the refresh)
- plugins/maestro/.claude-plugin/plugin.json (version; whoever merges second takes the next one)
- parallel OK with 403, 404 and 405 (epic token-saving): they share only the version, the generated files and possibly one line of a plugin script; whichever merges later brings in main, rebuilds and takes the next version

## Blocked by

None — can start immediately
