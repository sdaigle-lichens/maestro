# Report r025: 252-post-mortems-are-recorded-without-asking-and-the-manager-presents-the-epic-s-unreviewed-items-on-request.md

- Task: 252-post-mortems-are-recorded-without-asking-and-the-manager-presents-the-epic-s-unreviewed-items-on-request.md
- Written: 2026-12-12T16:32:04.297Z
- From session: manager-worker-messaging-252

Approval request: commit stop for 252-post-mortems-are-recorded-without-asking-and-the-manager-presents-the-epic-s-unreviewed-items-on-request.md, commit cc9dbd39230c3cb85fe4c586213a77a07e99425a (HEAD before commit; work is uncommitted in /home/superadmin/gits/maestro-task-252).

Proposed commit message:
feat(epics): record post-mortem items per epic without asking (task 252)

Files: epics.ts and plugin-entries/maestro-epic.ts (post-mortem.json store; post-mortem-add/review/decide; lock, atomic stamped write, stale-view refusal; no-epic worker add refuses), generated libs and .claude/scripts mirrors, orchestrator template + rendered skill (worker end step), maestro-manager and maestro-post-mortem skill text, task-queue and maestro-architecture concept skills (+ scribe-output ASTs), plugin.json, new test post-mortem-items-252.test.ts.

Only targeted tests ran (post-mortem-items-252.test.ts + parity.test.ts: 56 passed); no full suite, by the user's instruction. Reviewer: SUCCESS. Plugin version still 0.16.54 (same as main): the bump to 0.16.55 happens at the rebase, as a second commit needing its own approval.
Review file: /home/superadmin/gits/maestro/.claude/maestro-tasks/252-post-mortems-are-recorded-without-asking-and-the-manager-presents-the-epic-s-unreviewed-items-on-request.review.md
