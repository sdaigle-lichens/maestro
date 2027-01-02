# 463: commit approval request

Task: 463-the-settings-page-test-survives-a-slow-first-load-and-one-failed-mount-cannot-fail-the-others.md. Branch task-463, worktree /Users/samuel-d/Documents/gits/maestro-task-463. It will be committed on top of b396bccf5a1d37eb5dbcad5b630b814c2cbe4f87 (uncommitted tree 13545f4f7d3a04b8520ea1cf19d36195867a35a2).

Proposed commit message:
    test(renderer): settings page test survives a slow first load and an abandoned mount (463)

    Load the route tree in a file-local beforeAll with a 120 s limit. Give each mount its own host and root.
    An ended mount renders nothing. afterEach waits up to 30 s for an abandoned mount, so an open act()
    scope can't fail the later tests. The fast-test-suite skill gets one note on renderer mount warm-up.

Files (staged by path):
- apps/maestro/test/renderer/maestro-settings-page-456.test.ts (test code only; same 37 tests, same assertions)
- apps/maestro/.claude/skills/fast-test-suite/SKILL.md (+4 lines, added by @scribe). This is a SKILL change: under manager approval it needs the user's recorded answer.

Outcome of the workflow (Tests: @test, @reviewer, @scribe): all SUCCESS.
- Reproduction (q014, option A): forced slow first mount, 37/37 fail before and 1/37 after. Forced failed first mount, 1/37 before and after. The forcing code is removed.
- First test: 20.36 s before, 149 ms after (same machine).
- The file alone: 37/37. test/renderer/ three times: 719/719 each run.
- `just typecheck` exit 0; `just lint-file` exit 0; `just affected-tests` 436 passed in 7 files, on tree 13545f4f. @reviewer: prettier clean; test count unchanged.
- Shared test config, app code and plugin files are unchanged. No version bump.
- Full verification left to the landing (the merge turn's `tested`).

Open points: a timed-out test body can still read the module-level `host` after its mount resolves. The reviewer judged this not a defect. The GlobalDocsIndex "reading 'sections'" stderr message is out of scope and left alone.
