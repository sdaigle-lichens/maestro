# A host worker's commit takes 218's fallback on the error Claude Code's sandbox really gives

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Task 218 gave a host worker a commit grant and a fallback: when committing on branch task-NNN fails, commit on a detached HEAD, then run the advance-branch helper, which moves only task-NNN, fast-forward only. Its guidance triggers only on `Unable to create '.../refs/heads/task-NNN.lock': Read-only file system`, and its test model reproduces that error with a bubblewrap layout where refs/heads is read-only. Task 291's host probe (round 2, .claude/epics/containerized-workers/probe-291/result2.md, check C6) ran a real Claude Code session in a prepared worktree. There, main's whole .git is writable and refs/heads/task-NNN is its own read-write file bind. A plain commit failed with `fatal: couldn't set 'refs/heads/task-991'`, so a worker following the guidance never takes the fallback. Assumed, unverified: the rename of the lock over the bind-mounted ref fails. The fallback itself was not run. The earlier 201 trial recorded a plain commit succeeding, so the failure may depend on the Claude Code version or bind layout.

Step 0: read this task's `## Manager direction`. The manager adds probe round 3's result there before work starts: whether the detached commit plus helper works live, and whether a rename over the bound ref fails. If the result shows the fallback does not work, stop and report before changing anything.

Then make the guidance match what really happens. Every place that names the trigger must also name the real error, or name commit failure on the task branch in general if round 3 shows that is the safer rule: the orchestrator template, the maestro-manager skill, the task-queue skill's task-claims notes, and the prepare command's printed message in maestro-task-status. Decide, from round 3, whether the grant should keep granting the branch's own ref file as a separate entry when that bind is what breaks a plain commit. Any change to the grant keeps 218's denies and the helper entry. Rebuild 218's test model so it reproduces the real layout (main's .git writable, the task ref as its own bind) and asserts the fallback works there, keeping the old layout's case too. Code changes include the hand-written plugin script maestro-task-status.cjs and its .claude/scripts mirror, tests, the template and skill text, and a plugin.json version bump.

## Acceptance criteria

- [ ] Step 0 was followed: the round 3 result in `## Manager direction` was read before any change, and the work stopped with a report if it showed the fallback does not work
- [ ] Every place that tells a host worker when to use the detached-commit fallback names the error the probe saw (`couldn't set 'refs/heads/task-NNN'`) or a rule that covers it, as well as the old `.lock` error
- [ ] 218's test model has a case with main's .git writable and the task ref as its own bind, and the fallback (detached commit, then the helper) advances task-NNN there; the old layout's case still passes
- [ ] Any change to the commit grant keeps the denies on config.worktree, gitdir, commondir, the worktree's .git file and .claude/scripts, and the helper's excludedCommands entry
- [ ] plugin.json version is bumped (patch) and the .claude/scripts mirror matches (parity test green)
- [ ] The done report says which result in round 3 the change relies on, and that a live host commit by a real worker is still to be confirmed on the next host worker

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs (prepare message, maybe worktreeGrantFor) and its .claude/scripts mirror
- plugins/maestro/templates/maestro/SKILL.md and the rendered .claude/skills/maestro/SKILL.md
- plugins/maestro/skills/maestro-manager/SKILL.md
- .claude/skills/task-queue/sub-concepts/task-claims.md
- apps/maestro/test/core/advance-branch-218.test.ts
- plugins/maestro/scripts/maestro-advance-branch.cjs (header comment gives the old cause)
- .claude/skills/maestro-architecture/SKILL.md (the 218 bullet gives the old cause)
- plugins/maestro/skills/maestro-install/references/sandbox.md (worker branch commit: check whether it needs the new cause)
- plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with the host-worker records ticket, merge order this one first, the other rebases and re-bumps; 222 is blocked by this one; 291 (documentation) comes after it, not a hard blocker. 212 changes maestro-task-status.cjs, the manager skill, maestro-architecture and plugin.json too: whoever merges second rebases

## Manager direction

**Probe round 3, section S2 (2026-12-11, live Claude Code session in a prepared host worktree, Linux; plugin 0.16.52). The fallback works: go ahead.**

- Plain `git commit` on the task branch: `fatal: couldn't set 'refs/heads/task-991'` (exit 128), the same as round 2.
- A rename over the bound ref: `mv: cannot move ... to '.../refs/heads/task-991': Device or resource busy`. The cause assumed in "What to build" is confirmed: the ref is its own bind mount, so git cannot rename its lock over it.
- Detached commit, then the helper typed exactly as granted: worked. `advance-branch: task-991 d857f120a0e0 -> 7f0be1647052; HEAD is back on task-991`. Main did not move.

On the grant's own ref-file entry: Claude Code itself grants the whole common `.git` to a worktree session (round 3, S1a and S1b), so on Linux that entry is what turns a working path into a busy mount. That a plain commit succeeds without the entry is inferred, not tested. macOS was not probed. Default: leave the entry alone. If you change it, say in the done report what was tested and keep the fallback either way.

**From the plan-reviewer's check of this ticket (2026-12-11):**

- Trigger wording: use the general rule, "a commit on task-NNN fails because the branch ref cannot be updated", with both known errors as examples, so a third message does not strand a worker.
- Keep the stated limit: the helper is fast-forward only, so a rebase inside the sandbox still cannot move the branch.
- The bubblewrap cases in `advance-branch-218.test.ts` are skipped where bubblewrap is not usable (`describe.skipIf(!BWRAP)`), which includes the worker image, so a green suite in the container does not prove criterion 3. Before the merge request, ask for the user's run on the host, outside the sandbox, of `! pnpm --filter maestro exec vitest run test/core/advance-branch-218.test.ts`, and record in the done report that the bubblewrap cases ran and passed on the commit to merge.
- The mirrors are refreshed by the user with `! pnpm refresh:runtime`.

## Blocked by

None — can start immediately
