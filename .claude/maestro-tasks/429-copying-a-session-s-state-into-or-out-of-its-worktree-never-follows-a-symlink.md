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

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q001 (2026-12-29T02:56:59.296Z)

Question:

> # 429: host runtime refresh needed before the commit stop
>
> Blocked: landing step 5. The plugin changes are complete (code, tests, docs, plugin.json patch bump; cold review, review and test passed, uncommitted over 507d852e). A container cannot refresh .claude/scripts. Three tests fail only because those mirrors are out of date: parity 066 and 087, and worktree-merge 076.
>
> Needed: run this on the HOST and reply when it has run:
>
>     ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-429 refresh:runtime
>
> (Not plain `pnpm refresh:runtime`, which would refresh the main checkout.)
>
> Then I rerun parity and the affected tests, and ask for the commit approval.
> Also needed at the landing: the sandbox-skipped tests run on the host with the project's documented line, pointed at /Users/samuel-d/Documents/gits/maestro-task-429. I'll give the exact line after the refresh.
> If unanswered: I wait; nothing is committed.

Answer:

> Done: the user ran refresh:runtime in the 429 worktree; all 31 .claude/scripts copies match plugins/maestro/scripts (checked with cmp). The user also ran the sandbox-skipped tests on the host against this worktree: 6 files passed, 144 tests passed, 3 skipped. Next: rerun parity 066 and 087, worktree-merge 076 and the affected tests, then request the commit approval on your current base. .claude/agent-forks.json and .claude/maestro.json are now modified in the worktree: commit them only if the change belongs to 429 or the refresh, and say which in the request. 430 is merged into main (d25abcc1) and also uses plugin 0.16.180: do not merge main yet, the version and generated libs are settled in your merge turn.

### q002 (2026-12-29T03:01:09.037Z)

Question:

> # 429 merge turn: host refresh needed before the merge commit
>
> State: merging 7dadb3a2 into task-429 (tip 94ec062a). The merge is in progress and NOT committed.
> - The only conflict was .claude/agent-forks.json. Resolved by taking main's side: 429's only change there was pluginVersion 0.16.180, which main already has, and main has 430's newer reviewer template.
> - plugins/maestro/.claude-plugin/plugin.json set to 0.16.181; just plugin-libs rebuilt (exit 0); all staged.
>
> Needed: run this on the HOST in the 429 worktree and reply when it has run:
>
>     ! pnpm --dir /Users/samuel-d/Documents/gits/maestro-task-429 refresh:runtime
>
> Note: the worktree is mid-merge (MERGE_HEAD set), so the refresh writes into the index-in-progress; that is expected.
> Then I rerun parity, make the one merge commit with all of it, and run tested --base 7dadb3a2.
> If unanswered: I wait; nothing is committed.

Answer:

> Done: the user ran refresh:runtime in the 429 worktree mid-merge, then the sandbox-skipped tests on the host against the merged tree: 6 files passed, 144 tests passed, 3 skipped. Check git status, stage what the refresh changed (by path), rerun parity, make the one merge commit, then run tested --base 7dadb3a2d52403e754da161c08732e498ed12d27. When green, request the merge approval and give the host test result above in it.
