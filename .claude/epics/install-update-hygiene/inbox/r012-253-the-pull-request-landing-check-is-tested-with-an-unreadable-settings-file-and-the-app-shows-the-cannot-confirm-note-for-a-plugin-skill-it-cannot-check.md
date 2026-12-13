# Report r012: 253-the-pull-request-landing-check-is-tested-with-an-unreadable-settings-file-and-the-app-shows-the-cannot-confirm-note-for-a-plugin-skill-it-cannot-check.md

- Task: 253-the-pull-request-landing-check-is-tested-with-an-unreadable-settings-file-and-the-app-shows-the-cannot-confirm-note-for-a-plugin-skill-it-cannot-check.md
- Written: 2026-12-13T03:12:18.625Z
- From session: install-update-hygiene-253

## Task 253: done, committed, not merged yet

**Outcome:** both parts were delivered, and nothing was left out.

1. **Landing check test.** `pr-plan` is tested with a user settings file that exists but cannot be read (chmod 000):
   - it prints `PR-READY` and exits 0, so the pr skill counts as available and landing is not blocked;
   - as a control, the same setup with a readable file that does not enable the plugin stops landing (`PR-STOPPED`);
   - missing and unparseable settings files also stop landing.

   The test is in `apps/maestro/test/core/pr-record-193.test.ts`.
2. **App note.** `SkillRefNotice` now shows the report's `unconfirmedNote`, verbatim, as a muted line on /workflows and /maestro:
   - it shows with or without suggestions;
   - it has its own Dismiss button;
   - no main-process change was needed.

   The renderer tests are in `apps/maestro/test/renderer/skill-ref-mark.test.ts`. The `workflow-view` concept skill is updated to 2.4.

No file under `plugins/` changed, so there is no version bump.

**Commit:** a40ea7e3 on task-253, rebased onto main 58bc5d0a (no change).

**What was run on it:**
- the type check;
- the affected tests: 8 files, 135 tests, all passing;
- the app's ESLint on the 4 changed source and test files: clean;
- `maestro-task-status.cjs tested --base 58bc5d0a`:
  - inside the agent sandbox: red, 1 of 6850 tests, see the findings;
  - run by the user outside the sandbox: 349 of 349 files passing, `VERIFY PASSED`, recorded GREEN for a40ea7e3.

**full verification green on it**

**Findings:**
- `test/core/worktree-broken-registration-281.test.ts:156` runs recovery commands that `mkdir -p /tmp/maestro-recover-task-281`. That write is outside `$TMPDIR`, so the test fails in every sandboxed session (`mkdir: Read-only file system`). Suggested ticket: make the recovery folder in that test honour TMPDIR.
- The root `just lint-file` recipe lints nothing for files under `apps/`: the root `eslint.config.mjs` ignores `apps/**`, so it prints only an ignored-file warning, which reads as a pass. Suggested ticket: have the recipe use the package's own ESLint config.
- Not covered by a test: the Dismiss click (the renderer tests have no DOM). Nobody has looked at the note in a running window.

**Post-mortem items:**
- p001: `lint-file` skips `apps/`.
- p002: the frontend agent's channel-file write from the worktree was denied. Its payload was passed in the test agent's prompt instead.

**Suggested ticket changes:** none.
