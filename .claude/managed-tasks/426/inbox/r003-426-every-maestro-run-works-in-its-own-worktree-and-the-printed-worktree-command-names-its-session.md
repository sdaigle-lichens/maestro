# Report r003: 426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.md

- Task: 426-every-maestro-run-works-in-its-own-worktree-and-the-printed-worktree-command-names-its-session.md
- Written: 2026-12-28T17:44:57.029Z
- From session: task-426

task 426 committed: 99df23ac23138fa3fe7516d206e0f85da59ee4d7 on task-426 (parent 5c90a4b8), commit approval recorded at 5c90a4b8.
files: 29 tracked files, incl. the refresh's .claude/scripts mirrors, agent-forks.json, maestro.json, settings.json; the .review.md brief left out (untracked).
ran on the tree: parity.test.ts + 9 affected test files 365/365, just typecheck ok (just lint, just check passed at review).
full verification left to the landing (merge turn: tested --base <sha>).
host-run-change: the commit touches .claude/scripts/**, .claude/skills/**, .claude/settings.json, .claude/maestro.json and plugin source, so the merge needs the user's recorded answer.
version rule: any change under plugins/maestro/ bumps plugin.json (patch); this commit sets 0.16.177; re-check it against the default branch in the merge turn.
note: git commit printed "Unable to create .../.git/packed-refs.lock: Read-only file system", but the commit and the task-426 ref are in place.
follow-up: bindSessionToWorktree copyDir symlink finding (per q001).
