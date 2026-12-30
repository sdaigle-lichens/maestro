Merge request: task 444 (developer skills: handle the 19 skill-gap reports)

- Branch task-444, tip 7fd28bc1e317e99f7ba6a78df7102240fbd1d6cb: task commit d26dd585 merged with the handed default-branch commit 6c8fc9212d851add3b29349969d7611a24ab7462 (clean merge, no conflict).
- Full verification green on it: `pnpm verify` exited 0 on 7fd28bc1 (log /Users/samuel-d/Documents/gits/maestro/.claude/logs/verify-20261229T200506.log). The log has no SANDBOX SKIPS. Recorded GREEN by `tested`.
- The change is documentation only: 6 skill files (.claude/skills/** and apps/maestro/.claude/skills/**) plus the outcomes note. The skill files are files the host runs, so the merge needs the user's recorded answer (host-run-change).
- No version rule applies: nothing under plugins/ changed.
- After the approval, the host runs the command `node .claude/scripts/maestro-task-status.cjs merge "444-developer-skills-handle-the-19-waiting-skill-gap-reports.md"` prints.
