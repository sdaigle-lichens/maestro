# Merging a task commits main's leftover bookkeeping first, and a rebase the sandbox would block touches nothing

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Two Maestro landing commands should leave the checkout as they found it, plus two small follow-ups from task 200's report.

(1) Merge and main's bookkeeping. Several epic managers and tools write tracked bookkeeping files on the main checkout: the shared task tracker `status.json`, any epic's records under `.claude/epics/` (EPIC.md, state.json, inbox files), and code-graph's `scribe-output/` graphs. Today a merge often finds some of these uncommitted, and the user or a manager has to work out who commits what first. The `maestro-task-status.cjs merge` command already commits generated files before it merges. Extend that: before merging, it commits any dirty or untracked files under exactly those bookkeeping paths in one separate commit, with a message naming the task being merged (for example `chore: bookkeeping before merging task-200`). Then it merges as today. Any other dirty file on main (real code, skills, settings) still makes it refuse, naming the files, as today. If only bookkeeping files are dirty, no extra question is asked. State in the report exactly which paths count as bookkeeping. Example: main has `status.json` and `.claude/epics/other-epic/state.json` modified and `src/foo.ts` modified: the merge refuses and names `src/foo.ts` only. With `src/foo.ts` clean, it makes the bookkeeping commit, then the merge commit.

(2) Rebase that the sandbox would block. In task 200's run, `maestro-task-status.cjs rebase`, run from a sandboxed worker session inside its task worktree, failed with `unable to unlink old '.claude/scripts/lib/maestro-epic.cjs': Operation not permitted`. Git stopped partway and left the worktree half switched to main's files (a dirty tree and 8 untracked files) while the command printed "Nothing was rebased". The user had to restore the tree by hand. Fix: before it starts, `rebase` works out which files the rebase would rewrite in the worktree (the files changed between the branch's base and the new base), and checks it can write each one. If any can't be written, it changes nothing and prints the exact `!` command for the user to run on the host. If a rebase still fails partway for another reason, the command leaves the worktree as it found it (abort, and restore it if it isn't clean) and its message says what happened, never "Nothing was rebased" over a changed tree. Assumed, unverified: a write check from Node (for example `fs.accessSync` with W_OK, or opening the file for append) reports a sandbox denial for paths such as `.claude/scripts/**`. Confirm it does under the macOS sandbox before relying on it. If it doesn't, use another check that does, and say which in the review brief.

(3) `plugins/maestro/scripts/maestro-write-tasks.cjs` has no copy under `.claude/scripts/`, so the parity test doesn't cover it. Either mirror it like the other plugin scripts (so `pnpm refresh:runtime` and parity cover it), or, if it is deliberately run only from the plugin path, add a line where the runtime assets are listed saying why. Choose one and state it in the review brief.

(4) The shared vitest `testTimeout` (60 s for the unit project, task 200) is described in no skill. Add one line about it to the repo's developer docs where test conventions live (a `.claude/skills/` concept skill, never under `plugins/`).

Includes source code and its messages, tests (a merge with only bookkeeping dirty, a merge with bookkeeping plus a code file dirty, a rebase with an unwritable path that leaves the tree untouched), the maestro-manager and task-queue skill text where they describe merging or rebasing, rebuilt generated libs, refreshed `.claude/scripts` mirrors (the user runs `pnpm refresh:runtime`), and a plugin patch bump.

## Acceptance criteria

- [ ] `merge` commits dirty or untracked files under the bookkeeping paths (status.json, .claude/epics/**, scribe-output/**) in one separate commit before merging; any other dirty file still makes it refuse, naming only those files; tests cover both cases
- [ ] `rebase` checks the files it would rewrite before starting; if one can't be written it changes nothing and prints the `!` command; a test shows the worktree is untouched
- [ ] A rebase that still fails partway leaves the worktree as it found it, and its message never says "Nothing was rebased" over a changed tree
- [ ] The sandbox write check is confirmed to detect a `.claude/scripts` denial (or the replacement check is named) in the review brief
- [ ] maestro-write-tasks.cjs is either mirrored and covered by parity, or documented as plugin-path only
- [ ] The 60 s unit testTimeout is described in a developer skill under .claude/skills
- [ ] Full suite green; plugin.json patch bump, generated libs rebuilt, .claude/scripts mirrors refreshed

## Touched surfaces

- plugins/maestro/scripts/maestro-task-status.cjs (merge and rebase), possibly apps/maestro/src/core/landing-guards.ts and plugin-entries
- plugins/maestro/scripts/maestro-write-tasks.cjs mirror or the runtime-assets list, apps/maestro/test/core/parity.test.ts
- plugins/maestro/skills/maestro-manager/SKILL.md, .claude/skills/task-queue text
- generated libs, .claude/scripts mirrors, plugins/maestro/.claude-plugin/plugin.json (version)
- parallel OK with 203 (shared: plugin.json, libs, possibly maestro-task-status.cjs): whichever merges second rebases and takes the next patch

## Blocked by

- `200-docker-workers-notice-a-stale-task-body-a-git-rewritten-epic-state-and-an-in-container-merge-of-main.md`
