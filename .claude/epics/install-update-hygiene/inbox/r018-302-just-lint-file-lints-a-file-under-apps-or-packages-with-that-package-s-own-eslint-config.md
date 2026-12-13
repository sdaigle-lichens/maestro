# Report r018: 302-just-lint-file-lints-a-file-under-apps-or-packages-with-that-package-s-own-eslint-config.md

- Task: 302-just-lint-file-lints-a-file-under-apps-or-packages-with-that-package-s-own-eslint-config.md
- Written: 2026-12-13T22:21:14.449Z
- From session: install-update-hygiene-302

Outcome: done. `just lint-file` lints a file under apps/<pkg> or packages/<pkg> with that package's own ESLint config (ESLint runs from the package folder), keeps the root config for other files (plugin hand-written scripts), and exits non-zero with `lint-file: NOT linted: ...` when the applicable config ignores the file (exit 2 for a missing or outside-repo file). It never passes silently.

Commit: 8513bc97 on task-302 (rebased onto main 39ccc4d8). Files: justfile, .claude/hooks/auto-lint-format.json, .claude/hooks/auto-lint-format.mjs, .claude/rules/auto-lint-format.md.

Verified: `pnpm verify` (the verify_command) ran on 8513bc97 and exited 0, recorded by `tested --base 39ccc4d8`. Full verification green on it.

Scope widened (user-approved): making lint-file fail on ignored files regressed the auto-lint hook, whose globs were wider than the ESLint configs (theme-bootstrap.js, maestro-session-cleanup.sh and 3 more classes of file). The hook globs were narrowed, and a per-rule `ignore` was added so that a file can skip lint but still be formatted. @test then ran the real hook on all 832 candidate files: 0 NOT-linted exits, and planted errors exit 2.

Your question, whether a file the hook sends can hit the NOT-linted exit: no, not after the hook fix (832/832 candidates exit 0 on clean code). The rule file now says the hook globs and per-rule ignore lists mirror each package's eslint.config.js and change in the same edit.

Findings and suggested follow-ups (not done here):
- The hook's Prettier rule has no ignore for the generated scribe-output/*.json. A bulk hook run reformatted 36 of them (restored). This predates the task.
- The hook globs copy each package's ESLint scope by hand; they drift whenever an eslint.config.js changes.
- Minor: in the recipe, `[ -f ] && cd || ...` would print "no such file" if the cd itself failed (unreadable folder).
- Cosmetic: a header comment line in auto-lint-format.mjs is over the wrap width. `.claude/hooks/` is sandbox-protected, so it was left as is.

Post-mortem items recorded: p009 (the ticket missed the auto-lint hook as a caller of the recipe), p010 (a resumed backend gave no backend->test payload), p011 (a leftover read-only .git/config.lock blocked the worktree step), p012 (handoff-label drift: backend `done`, test `pass`, which forced two user stops).
