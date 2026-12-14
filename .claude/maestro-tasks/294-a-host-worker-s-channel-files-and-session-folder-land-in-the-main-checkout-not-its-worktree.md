# A host worker's channel files are written, stamped and read in the main checkout, and a session started in its worktree gets the worktree protections

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Rewritten 2026-12-11 with the user, after a plan review compared the first version with the code. The file keeps its old name because other tasks refer to it. **The session folder does not move:** `session.json` and `log.jsonl` stay in the worktree's `.claude/maestro_sessions/<id>/` with a pointer in main (user decision, recorded in 292 part 5; design `074`).

Two defects affect a host worker started inside its own linked worktree. Both were found by reading the code; neither was reproduced end to end. Reproduce each with a failing test first, and report it if one does not exist.

**1. Channel lanes can split between two folders.** Channels belong in the main checkout (`074`: tasks and channels stay in main, session state and work move to the worktree). The lane root is taken from the hook's project folder, which for a session in a linked worktree is the worktree. What happens depends on whether the worktree already held a `session.json` at the first claim:

| At the first claim | Result today |
|---|---|
| The worktree has a `session.json` (probe round 2) | Only the pointer is written, with no `worktree` block in `session.json`. Agents get relative lane paths, so write, stamp and read all happen in the worktree: consistent, but the wrong place |
| The worktree has none (probe round 1: only a heartbeat and a log) | The claim creates `session.json` in main, and the `worktree` step should then add the block. Agents are told main's absolute lane path, while the stamping and reading hooks look in the worktree. The payload is never stamped or delivered |

Make the writer of a lane and every stamper, reader, consumer and retirer use the main checkout's `.claude/channels`. Resolve the main checkout in the channel code. Do not change what `hookProjectDir`, `projectRootCandidates` or `locateSessions` return: session state is found through them and must stay where it is.

**2. A session started in its worktree does not get the `worktree` block.** `bindStartedInWorktree` writes the pointer but not the block, and the `worktree` step then answers "already works in" and stops. The write guard that refuses file-tool writes to main's source acts only when the block exists, and so does the injected "Git worktree" note. Give such a session the block, so it has the same file-tool guard and note as a session that moved into a worktree. The note must be right for a session already inside its worktree; 292 part 7 covers the Docker wording.

**Audit.** This takes over part 4 of 292. Check every `hookProjectDir` / `maestroProjectDirs` caller (subagent log, session log, heartbeat, validate-tasks, enable-task-routing, session cleanup), the context-injection hook, and every join of a project folder with `.claude` and a shared folder that does not look up the main checkout. Shared records (tasks, claims, epics, channels, metrics, logs under `.claude/logs`) go to main. Session state is the named exception.

It includes code in the app's core and its plugin entries, hook and task-status scripts, tests, the maestro-architecture notes, regenerated libs, mirrors and a patch bump of the maestro plugin.

## Acceptance criteria

- [ ] Tests for both rows of the table, with a claimed task (`task-NNN` scope) and the real hooks: a lane is written, stamped, delivered and retired in the main checkout's `.claude/channels`, and nothing is written under the worktree's
- [ ] A session started in its worktree has the `worktree` block after its first claim, in both start sequences; tests show the write guard then refuses a file-tool write to main's source and still allows the shared records
- [ ] The injected worktree note is correct for a session started inside its worktree (test)
- [ ] Session state stays in the worktree with the pointer in main, and is still copied back when the worktree is removed (existing tests green)
- [ ] Every caller on the audit list is checked; the done report lists what changed and what was left, with the reason
- [ ] A session in the main checkout, and a project with no linked worktree or no git repository, behave exactly as before (existing tests green)
- [ ] Plugin libs rebuilt, mirrors refreshed (the user runs `pnpm refresh:runtime`), parity test green, maestro plugin patch bump, full suite green
- [ ] The done report gives the user the steps for one live host check, which a Docker worker cannot run: a real host worker's hand-off between two agents arrives through main's `.claude/channels`

## Touched surfaces

- apps/maestro/src/core/handoff-channels.ts (channelsRoot), worktree.ts (mainCheckoutRoot, reused), worktree-write-guard.ts (checked, changed only if needed)
- plugins/maestro/scripts/maestro-task-status.cjs (bindStartedInWorktree, the `worktree` command)
- plugins/maestro/scripts hook scripts: maestro-subagent-log.js, maestro-inject-agent-context.js, and the audit list
- apps/maestro/test/core/worker-worktree-204.test.ts and the channel tests
- plugins/maestro/scripts/lib/*.cjs (generated) and .claude/scripts mirrors
- .claude/skills/maestro-architecture (channels and session-state notes)
- plugins/maestro/.claude-plugin/plugin.json (version, patch)
- parallel OK with 293, merge order 293 then this one, which rebases, rebuilds libs and re-bumps. Shares maestro-task-status.cjs with 222 and 288, and the hook scripts with 275 and 290: whoever merges later rebases. Blocks 292

## Live host check (2026-12-12, on task 291, plugin 0.16.61)

Session `389d0212-27dd-4315-b04d-8dcb7dc0fd50`, host worker `host-workers-291`, hand-off backend to test.

1. Host worker on a trusted task: pass.
2. `worktree` block in the worktree's `session.json`, only `worktree.json` in main's session folder: pass.
3. Backend's files written in main's `.claude/channels/task-291/`: pass.
4. Moved to main's `.consumed/test/`: pass. **Content in the second agent's starting context: FAIL.** The session log records all 3008 characters as delivered, but by the agent's own account (relayed by the worker) it saw only a 2KB preview of the SubagentStart hook's output and a path to a saved file, which its sandboxed shell could not find. It read the hand-off from `.consumed/test/backend.1.md` instead, and it also missed its HANDOFF route labels.
5. No `.claude/channels` in the worktree: pass.

What this task changed works. The failure is in how a long starting context reaches the agent, a separate cause (epic post-mortem item p001). Whether Docker workers and main-checkout sessions have it too was not checked.

## Blocked by

None — can start immediately
