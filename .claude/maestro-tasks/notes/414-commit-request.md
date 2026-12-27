# 414 commit request (round 2)

Task: 414-the-manager-page-can-send-a-message-while-the-manager-is-working.md, branch task-414, HEAD before commit 4ab1b2620c7d99fce25a078a53ee31fba4d675c4 (= MAESTRO_WORKER_BASE).

## Corrections since the last round (rejection: cold review did not run)
- `node scripts/guard-diff-check.mjs 4ab1b262..HEAD` printed `guarded: apps/maestro/src/core/manager-page.ts` / `cold-review`.
- **@reviewer--cold-review ran on the full diff: SUCCESS**, no blockers. Its finding 2 was fixed: pickManagerOption read herdr's state before the transcript read, so a manager that started working during the read still got the pick typed. It now looks the pane up again as the last step before typing (working/blocked/not-live refused with unchanged wording; a different pane or session is `changed`). Tests added for flips during the read, including a same pane id with a different session.
- The cold reviewer re-checked the fix: **SUCCESS**. @reviewer re-reviewed it: SUCCESS. @test added the session-swap test. @scribe updated the skill's pick rule.
- Other cold-review findings, non-blocking and left as they are: hand-typing an option's text into the reply box while the manager works is a free-text reply, which the ticket allows; waiting-row matching compares main's clock with the transcript timestamp, which is the same host.

## Proposed commit message
```
feat(maestro): the manager page can send a message while the manager is working (414)

- reply rule: a reply goes through while the manager waits or works; blocked and
  not-in-herdr refusals unchanged, judged again at send time
- option picks get their own rule and IPC (managers:pick): only while waiting,
  refused with nothing typed otherwise,
  re-judged by a last herdr lookup right before typing
- a sent message shows at once as a row kept in the page for that manager,
  replaced one to one by the transcript's user row; its label says only what is
  known (sent, no confirmation it was read)
- 'Nothing was sent' only after a failed or refused send, never as a hint
- managers-rail skill documents the new rules and the absorbed-message limit

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Files (all under apps/maestro/, staged by path)
- apps/maestro/.claude/skills/managers-rail/SKILL.md
- apps/maestro/src/core/contracts.ts
- apps/maestro/src/core/manager-page.ts
- apps/maestro/src/core/managers.ts
- apps/maestro/src/main/ipc.ts
- apps/maestro/src/main/managers-rail.ts
- apps/maestro/src/preload/index.ts
- apps/maestro/src/renderer/src/components/manager-question-options.tsx
- apps/maestro/src/renderer/src/components/manager-reply-box.tsx
- apps/maestro/src/renderer/src/routes/manager.$key.tsx
- apps/maestro/src/renderer/src/utils/manager-page.ts
- apps/maestro/src/shared/ipc.ts
- apps/maestro/test/core/managers.test.ts
- apps/maestro/test/renderer/manager-page-268.test.ts

Includes a developer skill edit (apps/maestro/.claude/skills/managers-rail/SKILL.md), as the ticket requires. Nothing under plugins/ changes, so there is no version bump or runtime refresh.

## Verified
On the uncommitted tree this commit will hold: just typecheck passed; vitest test/core/managers.test.ts, test/core/manager-page-269.test.ts, test/renderer/manager-page-268.test.ts, test/renderer/manager-menu-269.test.ts: 210 passed, 0 failed (@test's last run); maestro prettier check clean (reviewer). Manager review m008 on-track. Full verification left to the landing (the tested run in the merge turn).
