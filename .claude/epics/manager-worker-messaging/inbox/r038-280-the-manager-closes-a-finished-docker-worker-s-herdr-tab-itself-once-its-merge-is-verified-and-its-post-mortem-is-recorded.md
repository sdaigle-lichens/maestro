# Report r038: 280-the-manager-closes-a-finished-docker-worker-s-herdr-tab-itself-once-its-merge-is-verified-and-its-post-mortem-is-recorded.md

- Task: 280-the-manager-closes-a-finished-docker-worker-s-herdr-tab-itself-once-its-merge-is-verified-and-its-post-mortem-is-recorded.md
- Written: 2026-12-13T12:59:21.763Z
- From session: manager-worker-messaging-280

Done: 280, the manager closes a finished Docker worker's herdr pane itself.

Commits on task-280 (rebased onto main 669dec1c): 228c622f (feature) and 05056932 (plugin 0.16.64 bump; task 239 took 0.16.63).
Verified: `tested --base 669dec1c` ran pnpm verify on 05056932, full verification green on it (recorded GREEN).
One note: in this host worker's sandbox the same run was red on one test only, worktree-broken-registration-281 (writes to /tmp directly; ticket 301). Run outside the sandbox it passed.

What changed: new `maestro-epic.cjs close-worker <slug> "<worker>"` closes only the pane recorded for a merged Docker worker (`w<n>:p<n>`, by id, `herdr pane close`). Any refusal falls back to asking the user with the reason. An unreachable herdr prints one `!` command (close, finish-worker, prune). Host workers are unchanged. The maestro-manager skill runs close-worker, finish-worker and prune after a verified merge and an acknowledged done report.
Herdr 0.9.5 check is in notes/280-herdr-close.md.
Not tested live: closing a pane that has a running Docker container in it. Watch the first real use.

Rebase conflicts resolved as the user chose: workers-and-landing skill version 3.1; task-queue and workers-and-landing ast.json rebuilt with code-graph extract and apply.
Post-mortem items: p003 (unrouted handoff label), p004 (payloads not written from the worktree), p005 (close gate admitted unverified input; fixed), p006 (sandbox blocked the skills stamp).
Sandbox issue seen while landing: git in this host worker failed intermittently on the main checkout's .git/config. The commit, rebase and refresh were handed to the user.
