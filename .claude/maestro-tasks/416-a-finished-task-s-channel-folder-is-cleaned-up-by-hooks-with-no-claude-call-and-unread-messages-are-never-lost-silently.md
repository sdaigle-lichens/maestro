# A finished task's channel folder is cleaned up by hooks, with no Claude call, and unread messages are never lost silently

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

When a task is finished and merged, its channel folder is cleaned up automatically by hooks and by scripts that already run, never by an instruction to an agent, the orchestrator or the manager. This is a code change to the channel sweep, the hooks and scripts that call it, tests, the generated plugin libs, the mirrors, the plugin version and the concept-skill notes.

**Observed on 2026-12-27 in this repository:** 1,074 files (5.7 MB) in 98 channel folders. 97 are task folders and every one of those tasks is done. 597 files are starting-context parts moved out for size, 383 are delivered messages, 68 are undelivered messages or other files, and 26 are the test agent's defect ledger.

**Causes, from reading the code:**
- The sweep empties a scope at once only when its own session ends for good. On a resumable end it only removes files older than 14 days.
- No step of finishing or merging a task triggers a sweep.
- The sweep reads the lane, delivered and context folders of a scope, never a file directly in the scope folder. The defect ledger (and one other loose file) is therefore never removed, and its folder never becomes empty. The oldest is 26 days old.
- Assumed, unverified: closing a worker's pane gives a resumable session end, or none at all. Confirm it first, because it explains why finished workers' folders stay.

**Token rule, the main constraint (user, 2026-12-27).** Use hooks as much as possible, and spend no Claude call or token on what a hook or script can do:
- No new instruction text in the orchestrator, the manager skill, its references, or an agent.
- Hooks clean silently: they add nothing to any session's context, whether they removed something or not.
- The only text a session may see is one line in the output of a command it already runs, and only when unread messages need a decision.

**When a task's folder may be cleaned.** All of these hold: the tracker says the task is done and its landing is recorded as merged (for a task that never had a branch to land, done and idle longer than the existing 24-hour session cap); no other session that may still be live or resumed owns the scope, judged as the runtime already judges it; and the check can read what it needs. Cannot tell means keep. A container never cleans another task's folder, since its view of the tracker can be stale.

**What runs it.** One shared function decides and cleans. The SessionEnd and SessionStart hooks call it for every scope, so a folder missed once (a crash, a killed pane) is picked up by the next session. The host command that finishes a worker calls it for that worker's task, so cleanup normally happens at once. The cost stays small on a project with many folders, and a failure never blocks a session or a command.

**What it removes and keeps.**
- Removed: delivered messages, moved context parts, the defect ledger and other loose files the runtime or its agents wrote, then the emptied folders.
- Kept: undelivered messages. An unhandled skill-gap report stays until a scribe handles it or a person drops it, and the 14-day age-out no longer deletes it silently. Any other undelivered message keeps the 14-day limit.
- The commands that finish a worker, mark a task done outside an epic, and check an epic's end boundary print one line with the count and the paths' folder when unhandled skill-gap reports exist, and nothing otherwise. A small command lists them, and drops named ones.
- The 14-day age-out also reaches loose files in a scope folder, for a task that is not finished.

**Existing leftovers** need no separate step: the first run of the hook after the update cleans the finished tasks' folders by the same rules, and leaves the undelivered messages for the user to look at.

Never follow a symbolic link out of the channels folder, and never delete outside it. How agents exchange messages (lanes, rounds, delivery, resume) does not change, and a worker that is resumed before its task is merged still finds everything.

## Acceptance criteria

- [ ] A test reproduces the leak first: after a resumable session end, a done and merged task's delivered messages, context parts and defect ledger stay. After the change the next SessionStart or SessionEnd hook removes them and the emptied folder.
- [ ] The done report says which session-end reason (or none) a closed Docker worker pane and a closed host session give, with the evidence. What the worker cannot observe in its environment is given as a host check.
- [ ] Finishing a worker on the host cleans its task's folder in the same command.
- [ ] Tests show nothing is removed when the task is not done, is done but not merged, has an open pull request, is owned by another session that may be live or resumed, or when the tracker or session state cannot be read; and that a run inside a container leaves other tasks' folders alone.
- [ ] An undelivered message survives the cleanup of its finished task. An unhandled skill-gap report also survives the 14-day age-out, until it is handled or dropped by the command.
- [ ] Loose files in a scope folder, the defect ledger included, are aged out after 14 days like the other files.
- [ ] The hooks print nothing and add no context in every case, pinned by tests. The one-line notice appears only when unhandled skill-gap reports exist, only in the output of the named commands.
- [ ] The change adds no instruction text to the orchestrator template, the manager skill and its references, or any agent file; the done report confirms it with the character counts before and after.
- [ ] A symbolic link in the channels folder is never followed for deletion, and nothing outside the folder is ever removed; tests cover both.
- [ ] The done report gives the added time of the SessionStart and SessionEnd hooks on a project with about 100 channel folders.
- [ ] The done report gives the host steps for a live check after the update: folder and file counts before and after the first new session, and the list of undelivered messages left for the user.
- [ ] The project-local and plugin SessionEnd cleanups follow the same rule; the libs and mirrors are regenerated, plugin.json gets a patch bump, the parity test passes, and the channel and hook notes of the maestro-architecture skill are current.

## Touched surfaces

- apps/maestro/src/core/handoff-channels.ts (sweep), and a new small module for the finished-scope decision, owned by this task
- apps/maestro/src/core/plugin-entries/ (exports)
- plugins/maestro/scripts/maestro-session-cleanup.cjs and maestro-session-cleanup.sh
- the plugin's SessionStart hook script
- plugins/maestro/scripts/maestro-epic.cjs (finishing a worker, end boundary) and maestro-task-status.cjs (done, listing and dropping reports)
- plugins/maestro/scripts/lib/*.cjs and .claude/scripts mirrors (generated)
- plugins/maestro/.claude-plugin/plugin.json (version)
- .claude/skills/maestro-architecture/sub-concepts/ (channels, hooks, handoff-contract)
- apps/maestro/test/core/ (sweep, hook and command tests)
- Runs after 415, which measures today's message sizes from the old channel files and also rebuilds the libs and bumps the version

## Blocked by

- `415-agent-messages-and-working-files-are-short-and-complete-and-the-manager-tells-the-user-only-what-they-need-in-plain-language.md`

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q088 (2026-12-27T19:00:10.146Z)

Question:

> # 416: host refresh needed before the commit
>
> Please run this on the host, in the 416 worktree:
>
> ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-416 refresh:runtime
>
> Why: the plugin changes are complete, and the container can't write `.claude/scripts`. Until this runs, parity.test.ts fails 2 checks, both from the stale copies.
> What I do next: re-run the parity test and the affected tests, then request the commit approval.
> If not run: I can't commit with parity green.

Answer:

> Host refresh done in the 416 worktree. Checked with cmp: lib/maestro-session, maestro-epic, maestro-session-cleanup, maestro-task-status and maestro-session-heartbeat match their sources. Rerun the parity and affected tests, then request the commit.
