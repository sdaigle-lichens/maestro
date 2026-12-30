# Report r071: 448-the-sidebar-shows-names-in-coloured-rectangles-readable-tooltips-and-blocked-workers-and-a-notification-tells-you-when-a-manager-needs-you.md

- Task: 448-the-sidebar-shows-names-in-coloured-rectangles-readable-tooltips-and-blocked-workers-and-a-notification-tells-you-when-a-manager-needs-you.md
- Written: 2026-12-30T22:01:09.137Z
- From session: manager-sidebar-448

Outcome: done
Task: 448-the-sidebar-shows-names-in-coloured-rectangles-readable-tooltips-and-blocked-workers-and-a-notification-tells-you-when-a-manager-needs-you.md
Commit: cf073870fe06284efcae31003c37abd287bf9af2 on task-448 (base 195bfbf5). Commit approved by the user's record.
Ran on it: `just typecheck` pass; `just affected-tests` 11088 passed, 0 failed, 16 skipped, no SANDBOX SKIPS (on the same tree before the commit); reviewer: `just lint`, `just check` pass. Full verification left to the landing (the merge turn's `tested` run).
Workflow: default; @backend, @frontend, manager review m019 on-track, @test (2 loop-back rounds: reviewer FAIL: a test, then blocked -> q007 option C), @reviewer SUCCESS, @scribe.
Findings:
- jsdom 31.3.0 devDependency of apps/maestro (q007); host needs `pnpm install` after the merge.
- jsdom has no layout: the AC1 check proves DOM placement outside the scroll container and computed position, not pixels.
- Plugin libs unchanged by `just plugin-libs`: no plugin.json bump needed.
- Commit changes .claude/skills/** (manager-page.md) and apps/maestro/.claude/skills/managers-rail/SKILL.md: host-run-change merge needs the user's recorded answer.
- Scribe wrote the other-session colour and tooltip wording from the task text, not a code read.
- .pnpm-store/ (1.1 GB, git-ignored) exists only in the worktree, from the jsdom install; nothing needs it; not deleted (the user's call).
- git commit printed "Unable to create .../.git/packed-refs.lock: Read-only file system" (container); the commit is on task-448.
Hand checks the container could not do: tooltips fully visible (hover, focus, scrolled); a real notification with sound; its click, also with no window open; the sidebar's look on macOS.
Post-mortem: p032, p033, p034, p035.
Suggested ticket changes: none.
