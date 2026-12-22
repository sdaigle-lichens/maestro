# 394: merge request (task-394 at e02ffa459bd8793f9d77d6cd21bc273eb9139851)

## Branch
- c4441805: feat(maestro), the 394 work (12 files).
- e02ffa45: merge of the handed base 0375fbbf. It had conflicts in maestro-epic.cjs and its .claude/scripts mirror and in two scribe-output graphs:
  - the lib was rebuilt with `just plugin-libs`;
  - the mirror was refreshed by the host's `pnpm --dir <WT> refresh:runtime`;
  - the graphs were regenerated with code-graph extract and apply.

## Verified on e02ffa459b
- `tested --base 0375fbbf`: `pnpm verify` exit 0, **full verification green on it**. Log: .claude/logs/verify-20261222T203015.log.
- Before the merge commit: parity 44/44 and `vitest --changed 0375fbbf` 267 files, 5921 passed, 11 skipped. Typecheck ok.

## Host-run files changed
The branch changes .claude/scripts/** mirrors and .claude/skills/** docs. By the merge rules, that needs the user's recorded answer.

## Left out of the merge
- .claude/maestro.json runtimeVersion bump: a refresh side effect, restored per q073.
- The notes/394-herdr-* files (findings note, probe script, hook dumps) and the 4 git-ignored probe logs. They were moved, not deleted, from the worktree into the main checkout's .claude/maestro-tasks/notes/, where they stay untracked. The worktree is now clean, so no `--accept-ignored` is needed.

## Version rule
Bump the patch version in plugins/maestro/.claude-plugin/plugin.json from the default branch's version, applied by the host.

## Live check still pending
The user's herdr restore check (steps in the note) has not been done.
