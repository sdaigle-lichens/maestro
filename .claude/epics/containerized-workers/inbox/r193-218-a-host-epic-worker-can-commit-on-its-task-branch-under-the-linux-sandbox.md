# Report r193: 218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md

- Task: 218-a-host-epic-worker-can-commit-on-its-task-branch-under-the-linux-sandbox.md
- Written: 2026-12-11T16:46:50.499Z
- From session: containerized-workers-218

Outcome: DONE (supersedes r190; 59a14fbc was never merged). With the 0.16.51 plugin installed, a host epic worker under the Linux sandbox can land commits on its own task-NNN branch. It does this through a sandbox-excluded helper that runs from the installed plugin. The worker still cannot move main or another branch, write packed-refs, or write its worktree's .git, gitdir, commondir or config.worktree. The earlier rename escape is closed: the helper no longer sits in a folder the worker can write or rename.

Commits on task-218, rebased onto main 8e1225e7:
- d4264447: the first feature commit, which was 59a14fbc before this rebase.
- 96d58deb: the rename-escape fix (12 files, approved as r192 on c75b5e5b before the rebase).
Plugin 0.16.51.

Verification on 96d58deb:
- `just verify` in the worker sandbox: lint, prettier and typecheck pass; tests 6580 passed, 1 failed. The failure is worktree-broken-registration-281, which needs /tmp, and /tmp is read-only in this sandbox.
- Host run by the user on the same commit: worktree-broken-registration-281, advance-branch-218 (including the live bubblewrap block: plain commit refused on task-001.lock, main refused, rename escape closed) and parity all passed, 77/77.
- Full suite: GREEN.

Findings:
- Rename escape: a host bwrap probe showed a worker could rename <wt>/.claude, plant a script at the excluded path and have it run outside the sandbox.
- The fix moves the helper to `maestro-advance-branch.cjs`, run from the installed plugin as `--task NNN --worktree <realpath wt>`. Its identity comes only from that command text.
- worker-worktree grants the exclusion only when no worker-writable root holds the helper. It checks the user, project, local and managed settings (including managed-settings.d and CLAUDE_CONFIG_DIR), TMPDIR and the worktrees' parent.
- Otherwise it prints "advance-branch NOT granted" and fails closed.
- The helper writes a fixed reflog message and identity. It re-attaches HEAD through its own O_EXCL lock and refuses symlinked or non-regular refs, logs and HEAD.
- @reviewer: FAIL once (settings sources, a git log path, a test-harness parent bind), then SUCCESS.
- Developer skills (task-queue, maestro-architecture, guard-design) describe the final design; guard-design has a new rename-bypass row.

Limits (not fixed):
- Nothing is granted until the 0.16.51 plugin with the helper is installed. This machine has 0.16.47, so prepare prints NOT granted here.
- Writable roots are read at prepare time from settings files only. A worker launched with --add-dir, or given /add-dir mid-session, is not detected.
- A rebase inside the sandbox still cannot move the branch: the helper is fast-forward only.
- An env-prefixed call is not excluded.
- Untested: a managed-settings.d drop-in (no seam), and a symlink swap after the checks (on macOS, at most one fixed reflog line).
- macOS is reasoned, not run live.

Outside 218 (raised with the manager):
- The user's additionalDirectories "~/gits" makes the main checkout's .git writable to any worker, which can then move main directly.
- The other shared relative `node .claude/scripts/...` exclusions likely have the same rename weakness.

Pending:
- Code-graph extract/apply did not run: the repo root has no tsconfig.json, so scribe's rule says to skip it.
- The version overlaps with in-flight plugin tasks; whoever merges later re-bumps from main.
