# Keep the manager page's open question correct, and never type into an open menu

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Code, unit tests and one project skill update in the desktop app. No plugin change and no version bump (no plugin bundle contains the functions concerned; confirm before landing).

Three problems the user reported on the manager page and the managers rail:
1. A question stays on screen when its answer was typed into a menu instead of the chat. Cause confirmed: a question closes only on a typed chat reply; a menu answer is recorded as a tool result.
2. An option picked in the app was typed into an open approval menu. Confirmed: neither reply nor pick checks for a pending menu, and a missing or unknown herdr status counts as waiting. Which status herdr reported at the time is not known.
3. A question disappears while the manager works, for example when a worker's message arrives. Cause NOT known. The page only disables the options while the manager works.

**Precondition (before this task is started).** The manager attaches redacted samples captured on the host with the user's help (a container cannot read host transcripts) and links them here. Transcript entries: a worker's doorbell event arriving idle and mid-turn; a worker's SendMessage; a menu answered by a listed option; a menu answered with free text; a dismissed menu; a compaction summary, with a question asked before the compaction; an interruption line; a resumed session with an unanswered menu; the entries around a question that vanished. Screens as herdr returns them: idle just after a numbered pick; idle with a numbered question; working on an ordinary tool; an approval menu; a permission menu. Also herdr's status while an approval menu is open. A sample that could not be captured is named here; its case uses a fixture marked assumed and is reported as assumed, not fixed. If the samples show a cause this task does not cover (a restatement without options, failed transcript reads), stop and ask the manager: the user decides.

**Part A: one rule for whether a question is still open, shared by the rail badge and the page.**
- A typed chat reply from the person closes it, as today.
- An answered AskUserQuestion of the manager, paired by tool-use id and answered after the question was asked, closes it when the answer is free text the person typed, that is, not one of that menu's own listed option labels.
- A listed option (Approve, Reject or any other) never closes it. A dismissed, errored or refused menu never closes it.
- If the recorded result does not let free text be told apart from a listed option, the question stays open and the done report says so.
- Text the person did not type never closes it: worker and channel messages, compaction summaries, interruption lines.
- A newer marked message with no options shows without options, as today; it never shows an earlier question's options.
- While the manager works, the question and its options stay visible, options disabled, as today.

**Part B: never type into an open menu.**
- The menu check has three results: menu, no menu, cannot tell. The reader the approval and permission buttons use stays unchanged.
- Reply and pick are both refused, nothing typed, on `menu`, on `cannot tell` and on a failed screen read. The message says to answer in herdr.
- Reply and pick are both refused when a fresh transcript read shows a pending AskUserQuestion of the manager. One explicit exception: when the screen clearly shows no menu, a typed reply is sent and a pick is refused.
- A missing or unknown herdr status refuses a pick, and the page shows the options disabled by the same rule. A typed reply is still sent when the menu check passes.
- A reply while an ordinary tool runs keeps working (task 414).
- Order before typing: transcript read, screen read, then a last pane lookup. A changed pane or session refuses both. For a reply, a fresh state of blocked or not live refuses; a move between waiting and working does not, and the result carries the fresh state. For a pick, the fresh state must be waiting.
- A menu can still open between the last check and the typing: that window is reduced, not closed. Say so in the code comment and the skill.

**Accepted limits (state them in the skill and the done report).** A typed rejection reason also closes an open question (the user's decision). A reply the manager absorbs mid-turn may leave the question on screen, because the transcript reader never returns it. A question asked before a compaction may no longer be returned by the reader; record what the sample shows.

## Acceptance criteria

- [ ] Unit tests cover every Part A case, for an epic manager and for a manager with no epic, built from captured samples or from fixtures marked assumed
- [ ] The rail badge and the page agree in every Part A case
- [ ] A test shows that a new marked question with no options never shows an earlier question's options
- [ ] Unit tests show that reply and pick send nothing to herdr for a pending AskUserQuestion, a menu on screen, a screen that cannot be judged and a failed screen read
- [ ] Unit tests cover a numbered question above an approval menu and above a permission menu (both refused), and the three normal screens (idle after a numbered pick, idle with a numbered question, working on an ordinary tool), which allow a reply
- [ ] Unit tests show: a pending menu in the transcript with clearly no menu on screen sends a reply and refuses a pick; an unknown status refuses a pick and disables the options on the page; a change from waiting to working during the checks still sends a reply; a changed pane or session refuses both
- [ ] Existing tests for recognising and answering approval and permission menus still pass, plus one showing that Part A does not change which pending menu is recognised
- [ ] The managers-rail skill states the closing rule, the menu check, its remaining window and the accepted limits
- [ ] The guarded files changed got the independent review their guard list requires
- [ ] The done report names every missing sample and assumed case, and lists the user's hand check: a question stays visible when a worker's message arrives; it disappears after an answer typed into a menu and stays after Approve or Reject; a pick is refused while an approval menu is open; a reply right after a pick is sent

## Touched surfaces

- apps/maestro/src/core/managers.ts
- apps/maestro/src/core/manager-page.ts (guarded)
- apps/maestro/src/core/manager-menu.ts (guarded)
- apps/maestro/src/core/contracts.ts
- apps/maestro/src/main/managers-rail.ts
- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/utils/manager-page.ts
- apps/maestro/test/core and apps/maestro/test/renderer (manager tests, new sample fixtures)
- apps/maestro/.claude/skills/managers-rail/SKILL.md

## Blocked by

- `435-managers-with-no-epic-get-an-avatar-and-a-manager-page.md`
