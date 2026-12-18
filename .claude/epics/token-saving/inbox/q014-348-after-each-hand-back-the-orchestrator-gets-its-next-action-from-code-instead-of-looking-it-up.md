# Question q014: 348-after-each-hand-back-the-orchestrator-gets-its-next-action-from-code-instead-of-looking-it-up.md

- Task: 348-after-each-hand-back-the-orchestrator-gets-its-next-action-from-code-instead-of-looking-it-up.md
- Question file: .claude/maestro-tasks/notes/348-settings-question.md
- Written: 2026-12-18T18:11:58.715Z
- From session: token-saving-348

# 348: the host refresh added 29 Maestro hooks to the tracked .claude/settings.json

After `pnpm --dir <task worktree> refresh:runtime`, the worktree's tracked .claude/settings.json gained 211 lines: every Maestro hook (step0, session-log, channel-write, approval, secret and human-review guards, the new maestro-next-action, and the rest) as project-local commands. On the base commit (852c1375) that file has no maestro- hook at all; this repo gets them from the plugin. Committing it would likely run each hook twice, once from the plugin and once from the local copy, and it is a settings change, so it needs the user.

The parity test and the affected tests pass without it (7 files / 227 tests, plus the template/STEPS files, 170 tests), and the type check passes.

What I'll do if unanswered: commit everything else (code, tests, libs, .claude/scripts mirrors, the rendered STEPS, docs, the .claude/maestro.json runtimeVersion bump to 0.16.120), leave .claude/settings.json uncommitted, and restore it with `git checkout .claude/settings.json` in the worktree.

Options:
- Exclude it (recommended): the plugin keeps delivering the hooks, nothing doubles. A refresh:runtime that writes these may be a bug worth its own ticket.
- Commit it: the project runs local copies of every hook. Check first that the plugin's hooks don't also fire.
