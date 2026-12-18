# 269 — direction brief (manager review, round 1)

## Goal
When a manager pane is blocked on a menu the page recognises, the manager page shows buttons that press that menu's keys through herdr (`herdr agent send-keys`). The pick is a real menu answer, so the existing human-review-gate hook signs approval records exactly as today; the app writes no record itself.

## Deviations
- None from the ticket's behaviour.
- Updating the managers-rail skill description is left to @scribe, as the workflow intends. @backend did not write the unit tests; they go to @test, the next step.
- @backend added `manager-menu.ts` and `manager-page.ts` to `.claude/skills/guard-design/guarded-files.txt`, because this code presses approval-menu keys. That makes this diff `cold-review` per `scripts/guard-diff-check.mjs`. The `default` workflow has no @reviewer-cold edge, so I plan to keep the success path (@test → @reviewer → @scribe) unless you direct otherwise.

## Decisions
- Approval menu: recognised only when the newest pending tool call is an AskUserQuestion with one question that carries the approval-escalation marker AND the screen's last numbered menu has Approve/Reject options. Keys are those options' digits, read from the screen.
- Permission prompt: any other pending tool call with a `Yes` option and a `No…` option on screen. Allow once sends the `Yes` digit. Deny sends `esc`, never a fixed digit (per the precondition).
- Anything else: no buttons; the read-only screen and "answer this in herdr" stay.
- Before sending, the screen is read again. The send is refused, with no keys sent, if the screen differs from the one the page showed (trailing whitespace ignored) or no longer recognises.
- Review file: the highest-round `<task>.review[-N].md` in the task worktree's `.claude/maestro-tasks/`, then the main checkout's. Opened with the OS default app.
- Not recognised, so no buttons: a question covering two stops in one call; a pending call not yet in the transcript. Colour codes on the screen are not stripped.

## Touches
- core: new `manager-menu.ts` (recogniser and review-file lookup); `manager-page.ts` (`page.menu`, `answerManagerMenu`, `managerReviewFile`); `contracts.ts`
- main: `managers-rail.ts`, `ipc.ts`; shared `ipc.ts`; `preload/index.ts` (new `managers.answer` and `managers.openReview`)
- renderer: new `components/manager-menu-card.tsx`; `utils/manager-page.ts` (pure helpers); `routes/manager.$key.tsx`
- `.claude/skills/guard-design/guarded-files.txt`
- No `plugins/` change, so no version bump and no runtime refresh.

## Sibling impact
- The reply-box task rebases on this one, per the ticket. The reply box still shows "answer this in herdr" while blocked, even when buttons are shown. That text was left to the reply-box task to keep this change confined.
- Shared files with that task: `shared/ipc.ts`, `preload`, `main/ipc.ts` and `routes/manager.$key.tsx`.

## Questions
1. Keep the `default` path with no cold review, even though the guarded-file list now names these files? Or add a @reviewer-cold step?

Commit: none yet (uncommitted in the worktree). Checks run: type check, lint and the affected existing tests (268 page, managers, herdr-client, guard-diff-check), all passing. The full verification is left to the landing.


---

# Round 2 — state at the commit stop

## Changed
- core: `manager-menu.ts` (new), `manager-page.ts`, `contracts.ts`
- main: `managers-rail.ts`, `ipc.ts`; shared `ipc.ts`; `preload/index.ts`
- renderer: `components/manager-menu-card.tsx` (new), `utils/manager-page.ts`, `routes/manager.$key.tsx`
- tests: `test/core/manager-menu-269.test.ts`, `test/core/manager-page-269.test.ts`, `test/renderer/manager-menu-269.test.ts` (all new)
- skills: `apps/maestro/.claude/skills/managers-rail/SKILL.md` (1.2), `.claude/skills/guard-design/SKILL.md` (2.24), `.claude/skills/guard-design/guarded-files.txt`, `scribe-output/guard-design.ast.json`

## Did
- @backend: built the recogniser, the key sending and the IPC, then fixed cold-review findings C1, C2 and C2b and the multi-call warning.
- @frontend: built the approval and permission card on the manager page.
- @test: added unit tests on recorded screens, transcripts and a fake herdr.
- @reviewer-cold: one-off dispatch for this run (the user's choice, q003). Two rounds; the last finding was fixed after round 2 and checked by @reviewer.
- @reviewer: passed (C2b confirmed closed).
- @scribe: managers-rail description and body; guard-design bypass rows 39-40.

## Corrections since the last round
- C1: the approval digits now come from the question's own option order, and the screen must match it exactly (one cursor, one "1." run, a ">" line is not a cursor).
- C2 and C2b: the review file is checked without following links, then copied through the checked file handle into an app-owned folder, and only the copy is opened.
- Exactly one pending tool call is required.

## Deviations from the ticket
- A real menu whose options appear in a different order from the question is refused (fail closed).
- Review-file copies under userData are never pruned.
- The reply box still says "answer this in herdr" while blocked; that is left to task 270 (manager's note).

## Verified
- Commit: the one proposed below, on top of 8a726670.
- Run on the final tree: the type check, plus vitest on the 7 affected files (manager-menu-269, manager-page-269, renderer manager-menu-269, manager-page-268, managers, herdr-client, guard-diff-check): 288 passed, 0 failed. ESLint and Prettier are clean on the changed files.
- Full verification left to the landing (the `tested` run in the merge turn).
- Checked by hand at acceptance: Approve from the page leads to a record signed by the real hook.

## Proposed commit message
```
feat(maestro): manager page answers approval and permission menus with buttons (269)

When a manager is blocked on a menu the page recognises, the manager page shows
buttons that press that menu's keys through herdr. The app writes no approval
record: the existing human-review-gate hook signs it from the real menu pick.

- core/manager-menu.ts: recogniser. Approve/Reject only when the single pending
  AskUserQuestion carries the approval-escalation marker and the screen lists
  exactly its options plus "Type something else", with one cursor and one "1."
  run; digits come from the asked option order. A permission prompt gets Allow
  once (the Yes digit) or Deny (esc). Anything else gets no buttons.
- answerManagerMenu re-reads the screen and refuses, with no keys sent, if it
  changed or is no longer recognised.
- Open review file: the latest review file (worktree first), checked no-follow
  and copied through the checked descriptor into userData/review-copies; only
  the copy is opened.
- IPC managers.answer / managers.openReview; renderer manager-menu-card.
- Unit tests on recorded screens, transcripts and a fake herdr.
- Skills: managers-rail 1.2 (description names the manager page), guard-design
  2.24 (bypass rows 39-40), guarded-files.txt lists manager-menu.ts and
  manager-page.ts.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```


---

# Merge turn: state at the merge stop

## Merge plan
- Merge task-269 at 5701c8783666ef99129edf31299c7e4405053c1a into the default branch on the host. That commit is a49422b5 (the task commit) merged with cf77151e (the commit handed over in the merge turn).
- The merge changes files the host itself runs: `.claude/skills/guard-design/SKILL.md`, `.claude/skills/guard-design/guarded-files.txt` and `apps/maestro/.claude/skills/managers-rail/SKILL.md`. It needs the user's host-run-change answer.

## Verified
- Commit 5701c878 (contains cf77151e).
- `pnpm verify` (verify_command) exited 0.
- Full verification green on it (the `tested` record).
- Log: /Users/samueldaigle/Documents/gits/maestro/.claude/logs/verify-20261218T161654.log
