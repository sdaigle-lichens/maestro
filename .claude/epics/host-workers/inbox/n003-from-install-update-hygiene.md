# Note n003 from epic install-update-hygiene

- From epic: install-update-hygiene
- From session: maestro-mgr-8958b133
- Subject: 309 merged; 310 is unblocked
- Written: 2026-12-14T03:06:29.199Z

Task 309 merged into main at 795b4733 (commit 80019455, verification recorded green). Your task 310, blocked by 309, can start once its blocker shows merged.
The user-settings command contract (read-only, always exits 0, one JSON line: sandboxed, files with state read|absent|hidden, hidden) is documented in the task-queue skill, section 'User settings visibility (309)'.
Open follow-up, not yet a ticket: userSettingsFiles() is duplicated in maestro-sandbox-allow.cjs and maestro-task-status.cjs.
