# Copying a session's state into or out of its worktree never follows a symlink

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

When a run gets its worktree, Maestro copies the session's state folder from the main checkout (or from the session's previous worktree) into the new worktree. When the worktree is finished, it copies the state back into the main checkout. Neither copy checks for symlinks, and the commands that run them can run outside the sandbox. Since task 426 nearly every run takes the first copy.

This is a code change to the task-status command in the plugin, with tests, clear messages, the runtime mirrors, a plugin patch version bump and the matching documentation.

Cause (read in the code, 28 December 2026): the shared copy function treats a symlink as a plain file and copies what it points to, so the content of a file the session cannot read can land in a folder it can read. It also writes to a destination path without checking that path or the folders above it, so a planted link can send the write elsewhere. The steps around the copy (writing session.json and the worktree pointer, clearing the old session folder) use the same unchecked paths. Found by task 426's cold review; no exploit has been run, so start with a test that shows it on the current code.

Behaviour wanted:
- A symlink among the files to copy is not copied and never read. The output names it, and the other files are copied.
- A symlink at the session folder itself, on the source or the destination side, or at a folder between it and the root of its checkout or worktree: the copy is refused, nothing is written or deleted through the link, and the message names the link and what to do. The session's existing state stays where it was.
- Links above the root of the checkout or worktree (a home or temporary folder that is itself a link) are legitimate and keep working.
- The same rules hold for the session.json and pointer writes and for clearing the old session folder.

Reuse what exists: the task-status command already checks for a link on the way for other worktree writes (tasks 310 and 426), and the core has no-follow file helpers that also cover a folder swapped between the check and the write. Prefer extending those to a new helper. If a race between check and write stays open, record it as an accepted limit in the guard-design notes.

Assumed, unverified: which finishing commands run the copy back outside the sandbox (merge, docker-merge, switch-back, finish-worker). List them in the done report.

Out of scope: the worker runtime's own copy function of the same name, unless reading it shows the same problem on a path a session can write; then report it, do not fix it here.

## Acceptance criteria

- [ ] A test that fails on the code before the change plants a symlinked file in the session folder pointing outside the project, runs the worktree command, and shows the target's content is not in the worktree
- [ ] The same holds when the state is copied from a previous worktree, and when it is copied back into the main checkout
- [ ] A symlink at the session folder or at a folder between it and the root of its checkout or worktree is refused on both the source and the destination side: nothing is written or deleted through it, the session's state is still in place, and the message names the link
- [ ] session.json, the worktree pointer and the clearing of the old session folder follow the same rule, each with a test
- [ ] A normal copy in each direction keeps every file and nested folder, and works when the project sits under a linked parent folder
- [ ] Task and freeform runs, and a new and an adopted worktree, are all covered by tests
- [ ] The guard-design notes and the task-queue notes on worktrees state the rule and any accepted limit
- [ ] The plugin version has a patch bump and the parity test passes after the host runtime refresh
- [ ] Every test file that covers the changed commands or messages is found by a search and run before the review, the landing guard files included (task 426 went red on two it had missed)
- [ ] The full verification is green at the landing, and the sandbox-skipped tests are run on the host with the project's documented line, pointed at the task's worktree

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs
- apps/maestro/src/core/no-follow-fs.ts (only if a helper is extended)
- plugins/maestro/scripts/lib/ (generated, only if core changes)
- .claude/scripts/ mirrors (runtime refresh on the host)
- apps/maestro/test/core/ (worktree-isolation and worktree finishing tests)
- .claude/skills/guard-design/ and .claude/skills/task-queue/sub-concepts/task-claims.md
- plugins/maestro/.claude-plugin/plugin.json (version)
- overlaps 427 and 428 (plugin.json, the generated libs, the mirrors, the guard-design notes): runs after both, on the user's decision

## Blocked by

- `427-a-script-that-only-writes-a-file-is-not-refused-as-a-commit-by-the-landing-gate.md`
- `428-agent-replies-lose-their-last-filler-and-a-docker-worker-writes-its-done-report-once.md`
