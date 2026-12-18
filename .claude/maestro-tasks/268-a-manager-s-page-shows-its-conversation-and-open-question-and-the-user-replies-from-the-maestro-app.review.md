# Direction brief: task 268, round 1

## Goal
The manager page the rail links to (`/manager/$key`):
- It shows the conversation from getSessionMessages, with tool activity collapsed.
- It pins the newest unanswered marked question above the reply box.
- The reply goes through `herdr agent prompt` only while the manager is idle or done. Otherwise it is refused with the reason and nothing is typed.
- A blocked manager shows its screen (`herdr agent read`) and "answer this in herdr".
- "Open in herdr" runs `herdr agent focus`.
- A one-line hint shows when the project has `manager_plain_questions` off.
- It also fixes the 267 gap: a reply starting with `<` now clears the needs-you badge.

## Deviations
- None from the ticket's scope.
- Manager messages show as plain text, not rendered markdown, so the page doesn't load the large markdown chunk.
- There is no render test of the page component, only of its pure helpers. This matches the epic's Testing depth decision.

## Decisions
- The needs-you badge and the pinned question use one shared rule, `openQuestionIndex` in `managers.ts`, so they cannot disagree.
- The page reads herdr fresh when it loads; it does not reuse the rail's 5 s snapshot.
- If the manager isn't live in herdr, the page falls back to the epic's recorded manager session id.
- The renderer passes only the manager's key over IPC, never a pane id. The main side finds the pane, and `managers:reply` checks the manager's state again at send time.
- A reply that opens with a tag the same text also closes (channel events, slash commands, system reminders) still doesn't count as an answer.

## Touches
- core: new `manager-page.ts`; `managers.ts` now exports `findLiveManager`, `readManagerTranscript`, `openQuestionIndex` and `isMarkedQuestion`, and has the `<` fix; `contracts.ts`
- main: `managers-rail.ts`, `ipc.ts`
- `preload/index.ts` and `shared/ipc.ts`: the new calls `managers:page`, `managers:reply` and `managers:focus`
- renderer: `routes/manager.$key.tsx`; new `components/manager-reply-box.tsx` and `utils/manager-page.ts`
- tests: `test/core/managers.test.ts` (fake herdr); new `test/renderer/manager-page-268.test.ts`
- Nothing under `plugins/` changed: no version bump and no refresh:runtime.

## Sibling impact
- `managers.ts` and `herdr-client.ts` are 267's modules (already landed). This task adds exports and calls; the rail's existing behaviour is unchanged, apart from the `<`-reply badge fix the ticket asks for.

## Questions
- A reply starting with `-` is passed after the pane id. Without a live herdr we couldn't check whether herdr reads it as an option. Should a later task check this by hand at acceptance, or is it acceptable as is?
- A reply that is itself a closed tag pair, like `<b>2</b>`, still doesn't clear the badge. Is that edge case acceptable?

## Verified
- On the uncommitted change at base c695e7a2: `just typecheck` (apps/maestro) ok; Prettier and ESLint clean; vitest on test/core/managers.test.ts, test/renderer/manager-page-268.test.ts, test/renderer/managers-rail-267.test.ts: 107 passed, 0 failed (run by @test and again by @reviewer).
- Full verification left to the landing (the `tested` run of the merge turn).
- Checked by hand at acceptance: a reply sent to a live, waiting manager; 'Open in herdr'; a reply starting with `-` (m003).

## Proposed commit (stop: commit)
Files staged by path (13): the 9 modified and 4 new files listed in `git status` under apps/maestro (src/core, src/main, src/preload, src/shared, src/renderer, test, .claude/skills/managers-rail/SKILL.md). Nothing under plugins/, so no version bump and no refresh:runtime.

```
feat(maestro): manager page shows the conversation and open question, and replies through herdr (task 268)

- core/manager-page.ts: loadManagerPage, replyToManager (only while idle/done), focusManager
- managers.ts: shared openQuestionIndex for badge and pin; a reply starting with < clears the badge
- managers:page/reply/focus IPC through contracts, shared/ipc, preload, main
- renderer: manager.$key.tsx page, manager-reply-box, utils/manager-page helpers
- tests: fake-herdr unit tests in managers.test.ts, manager-page-268.test.ts
- managers-rail skill describes the manager page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Merge plan (stop: merge)
- Commit: 0b40a20d1a7f346922b852a3bf09fe9374cc436b on task-268. It contains the handed default-branch commit c695e7a2; that merge was already up to date.
- Full verification: `pnpm verify` exited 0 on 0b40a20d (VERIFY PASSED, recorded GREEN by `tested --base c695e7a2`; log: .claude/logs/verify-20261218T145259.log). Full verification green on it.
- The host merges task-268 into the default branch (--no-ff, git only), removes the worktree and deletes the branch. No plugins/ change and no version bump. The branch changes `apps/maestro/.claude/skills/managers-rail/SKILL.md`.
