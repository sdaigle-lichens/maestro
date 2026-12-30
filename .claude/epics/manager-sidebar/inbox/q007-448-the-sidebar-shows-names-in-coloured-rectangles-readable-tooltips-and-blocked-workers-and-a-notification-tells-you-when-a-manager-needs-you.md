# Question q007: 448-the-sidebar-shows-names-in-coloured-rectangles-readable-tooltips-and-blocked-workers-and-a-notification-tells-you-when-a-manager-needs-you.md

- Task: 448-the-sidebar-shows-names-in-coloured-rectangles-readable-tooltips-and-blocked-workers-and-a-notification-tells-you-when-a-manager-needs-you.md
- Question file: .claude/maestro-tasks/notes/448-the-sidebar-shows-names-in-coloured-rectangles-readable-tooltips-and-blocked-workers-and-a-notification-tells-you-when-a-manager-needs-you.question.md
- Written: 2026-12-30T21:23:55.088Z
- From session: manager-sidebar-448

# Task 448: @test blocked on acceptance criterion 1's automated check

Blocked: @test (round 2, after @reviewer FAIL: a test). AC1 needs an automated check that the tooltip is not drawn inside the clipped sidebar (manager, not-running manager, other session; hover and keyboard focus; sidebar scrolled). The renderer badge, toggles and click navigation are also untested. All other tests pass: `just affected-tests` 11059 passed, 0 failed; `just typecheck` pass.

Why it can't run in this container (as @test reports it):
- Real Electron with CDP: exit 127, `libgtk-3.so.0` missing; installing it needs root (uid 501).
- Pinned Playwright Chromium 156: starts only with `--no-sandbox`. With the sandbox on: "Chromium sandboxing failed" (`unshare -U` not permitted, chrome-sandbox not setuid). The test-maestro skill forbids `--no-sandbox`.
- The repo has no jsdom or other DOM library; adding one would bring in a new test framework.

Options:
A. Approve `--no-sandbox` for the headless test browser in this container only, for this check (a local page from the built renderer, no remote content). The test runs here and stays in the suite.
B. Fix the worker image on the host (`worker_image.apt` with libgtk-3 and what Electron needs, or a setuid chrome-sandbox), then restart this worker with `--resume`.
C. Add a DOM library (e.g. jsdom or happy-dom) as a dev dependency and check the tooltip's portal and position against the scroll container's rect in it. This is weaker: there is no real layout, so it checks the DOM placement (outside the clipping element) and the computed position, not the pixels.
D. Leave AC1's automated check to a hand check by the user on the Mac and list it as a gap in the done report (the AC wording would not be met).

My pick: C. It runs in CI and in this container with no environment change. AC1 asks for a check that the tooltip "is not drawn inside the clipped area", and checking that the tooltip lives outside the overflow container (a portal) plus its computed position meets that. If unanswered I would ask again, not assume: C adds a dependency, and A relaxes a skill rule.
