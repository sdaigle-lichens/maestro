# Question q002: 344-maestro-update-runs-end-to-end-in-a-sandboxed-session-with-at-most-one-command-the-user-types.md

- Task: 344-maestro-update-runs-end-to-end-in-a-sandboxed-session-with-at-most-one-command-the-user-types.md
- Question file: .claude/maestro-tasks/notes/344-settings-hooks-question.md
- Written: 2026-12-18T12:13:19.988Z
- From session: install-update-hygiene-344

# Task 344: the host refresh re-added project-local hooks to .claude/settings.json

After `pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-344 refresh:runtime`, the worktree's .claude/settings.json gained ~200 lines: every Maestro hook (PreToolUse guards, SubagentStart/Stop, SessionStart, UserPromptExpansion, ...) as project-local commands running `$(git rev-parse --show-toplevel)/.claude/scripts/*.cjs`.

Task 290 (fe0405d9, "run Maestro's hooks only from files a sandboxed session cannot replace") removed exactly these. Likely cause: task 344 raised the protected-plugin floor to 0.16.117, the installed plugin on this machine is 0.16.116, so the installer no longer sees a protected copy and falls back to local hooks. Those would run from a worktree path a session can write, and duplicate the plugin's hooks.

Everything else from the refresh looks right (.claude/scripts mirrors, maestro.json runtimeVersion 0.16.117, parity + affected tests: 7 files, 215 passed).

What I propose, if unanswered: commit task 344 WITHOUT .claude/settings.json (leave it unstaged; the user restores it on the host with `! git -C /Users/samueldaigle/Documents/gits/maestro-task-344 restore .claude/settings.json`), and note in the report that after the merge the user should update the installed plugin to 0.16.117 (/plugin, then /reload-plugins) before the next refresh:runtime, or the same fallback recurs.

Options:
1. Exclude settings.json (proposed) — keeps 290's guarantee; the floor raise stays as agreed.
2. Commit settings.json as-is — re-introduces hooks run from writable paths (security trade-off; needs the user).
3. Re-open the floor decision (e.g. keep reconcile's report-reconcile entry from forcing a floor raise) — scope change back to @backend.
