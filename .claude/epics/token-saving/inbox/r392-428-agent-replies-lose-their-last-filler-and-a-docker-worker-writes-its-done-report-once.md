# Report r392: 428-agent-replies-lose-their-last-filler-and-a-docker-worker-writes-its-done-report-once.md

- Task: 428-agent-replies-lose-their-last-filler-and-a-docker-worker-writes-its-done-report-once.md
- Written: 2026-12-29T00:00:33.123Z
- From session: token-saving-428

outcome: 428 committed on task-428: 3ca7ea6ed84ca2032567eefdc4705230fc666f24 (base f52371a2). Plugin 0.16.178.
ran on it: typecheck, lint, check pass; 21 affected test files 546 pass, 1 skipped, parity green after the host refresh (q097). full verification left to the landing.
note: git printed "Unable to create .../.git/packed-refs.lock: Read-only file system" during the commit; the commit and the task-428 ref are in place.
version rule: plugins/<name>/ change bumps plugin.json patch; re-set it against the default branch in the merge turn if 427 lands first (then rebuild libs).
host-run changes: .claude/agents/**, .claude/skills/**, .claude/scripts/lib/** (merge needs the user's recorded answer).
ready for the merge turn.
