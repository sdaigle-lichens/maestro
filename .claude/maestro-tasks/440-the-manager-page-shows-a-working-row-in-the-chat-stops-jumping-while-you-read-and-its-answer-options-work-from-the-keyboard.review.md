# Direction brief — task 440, manager review round 1

## Goal
Manager page: a "Working…" row instead of the old line, follow new rows only when the reader is at the bottom (else a "New messages" button), the label "Sent · not confirmed as read", refusal sentences that clear correctly and survive the 436 reload, answer options driven from the keyboard, plus the layout item you added (compact one-row header, wider chat, 440-direction-layout.md).

## Deviations
- None from items 1-5 or the layout item, per @frontend.
- Item 6 (skill docs) moves to the @scribe step later in the workflow.

## Decisions
- The pure decision helpers and the shared key rules live in a new module, apps/maestro/src/renderer/src/utils/manager-page-view.ts, beside manager-page.ts. That module owns the shared key helper.
- manager.$key.tsx is 625 lines, so it isn't split.
- Two tests in manager-page-268.test.ts were updated in place (old line, old label); none deleted. New coverage comes in the @test step.

## Touches
- routes/manager.$key.tsx, components/manager-reply-box.tsx, components/manager-question-options.tsx, utils/manager-page.ts, new utils/manager-page-view.ts (renderer only)
- test/renderer/manager-page-268.test.ts
- No main process, core or guarded file.

## Sibling impact
Renderer of the manager page only; no data contract or main-process change, so it doesn't touch other epic tasks.

## Questions
- Open doubt from @frontend: when a waiting row is replaced by its transcript row while the reader is not at the bottom, the "New messages" button can show. Is that acceptable, or should a replacement not count as a new row?
- Wide tables scroll inside their message, not just code blocks. Is that fine for the wider chat?

Checks so far: just typecheck passed; just affected-tests 576 passed / 0 failed (not re-run after a last test-id-only edit). Uncommitted. Full verification left to the landing.

## Commit request
Proposed commit on task-440 (base a65afb7248b2), message:

```
feat(manager-page): working row, steady scroll and keyboard answers (task 440)

- "Working…" row at the end of the chat while the manager works; old working line removed
- follow new rows only at the bottom, else a "New messages" button; a waiting row replaced by its transcript row doesn't count
- "Sent · not confirmed as read" label; refusal sentence clears on question change, send or pick, and survives the 436 reload
- answer options from the keyboard (arrows from an empty box, Tab/Shift+Tab, Enter, Escape), no focus trap
- compact one-row header, wider chat (manager direction)
- pure helpers in utils/manager-page-view.ts with tests; managers-rail skill and workers-and-landing manager-page sub-concept updated
```

Files (9): routes/manager.$key.tsx, components/manager-reply-box.tsx, components/manager-question-options.tsx, utils/manager-page.ts, new utils/manager-page-view.ts, test/renderer/manager-page-268.test.ts, new test/renderer/manager-page-view-440.test.ts, apps/maestro/.claude/skills/managers-rail/SKILL.md, .claude/skills/workers-and-landing/sub-concepts/manager-page.md.
Skill files change, so the user's answer is needed.
Verified: just typecheck pass; just affected-tests 620 passed / 0 failed on the uncommitted tree. Reviewer passed round 2 (its round 1 FAIL for duplicate key rule fixed). Full verification left to the landing.
Hand checks for the user in the app: working row shows and hides with the state; reading older messages while new ones arrive (New messages appears, clears at the bottom); answering a question with only the keyboard (Down from empty box, Tab, Enter, Esc); header and message width in wide and narrow windows.

## Merge request
Merge task-440 at 35b7f2e446608a394c943f3d849ffda9694472af (fe8acc81 + merge of handed default-branch commit 38118d2f4e06, clean, no conflicts) into the default branch.
Full verification: `tested` ran pnpm verify on 35b7f2e446608a394c943f3d849ffda9694472af: VERIFY PASSED, recorded GREEN (log .claude/logs/verify-20261229T190300.log); no SANDBOX SKIPS. Full verification green on it.
Host-run paths changed by the task: .claude/skills/workers-and-landing/sub-concepts/manager-page.md and apps/maestro/.claude/skills/managers-rail/SKILL.md, so the merge needs the user's recorded answer.
No plugins/ change, no version rule applies.
