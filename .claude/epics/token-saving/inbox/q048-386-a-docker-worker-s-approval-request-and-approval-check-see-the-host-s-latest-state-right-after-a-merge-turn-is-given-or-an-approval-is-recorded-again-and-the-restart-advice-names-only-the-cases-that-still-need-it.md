# Question q048: 386-a-docker-worker-s-approval-request-and-approval-check-see-the-host-s-latest-state-right-after-a-merge-turn-is-given-or-an-approval-is-recorded-again-and-the-restart-advice-names-only-the-cases-that-still-need-it.md

- Task: 386-a-docker-worker-s-approval-request-and-approval-check-see-the-host-s-latest-state-right-after-a-merge-turn-is-given-or-an-approval-is-recorded-again-and-the-restart-advice-names-only-the-cases-that-still-need-it.md
- Question file: /tmp/claude-1000/q386-shape.md
- Written: 2026-12-21T18:17:01.528Z
- From session: token-saving-386

Task 386 (p082): record shape for approval records and pending escalations, for the user to decide before it is built (the ticket requires this).

Problem: the host rewrites <keyDir>/<stop>.json (and <stop>.escalation.json) in place by rename; a running Docker worker keeps reading the old content, so approval-check said NOT APPROVED (wrong-commit) for 380 until a --resume. Directory listings are fresh in the container (385's finding); a renamed-over file's content is not.

Proposed shape (recommended), modelled on 385's merge-turn files:
- Each write is a NEW file: <keyDir>/<stop>/<seq>-<commit>.json (an escalation: <keyDir>/<stop>.escalation/<seq>-<commit>.json). A delete (escalateStop, a user answer clearing the escalation) writes a <seq>-tombstone name.
- seq = max present + 1, written on the host only, under a lock; older files pruned on each write. Never a clock.
- Readers (approval-check, approval-request, the landing approval gate, --unreachable) read ONLY the newest valid seq name. If that newest file is malformed, unsigned where a signature is required, or a tombstone: NOT APPROVED. Never fall back to an older file, so a stale view never acts on an older record.
- Signatures unchanged: the signed payload is the same, verified on read as today.
- Compatibility: the host also keeps writing the legacy <stop>.json, so an older container still works as today. A new container whose host is on an older plugin finds no seq files and fails closed (NOT APPROVED), with advice that names this case and says to relaunch the worker with --resume after updating the host's plugin.

Alternatives:
(a) One file per commit, <stop>.<commit>.json: simpler, but a second write at the same commit (a rejection then an approval, a reopen) is stale again.
(b) Force fresh reads (cache-busting opens, O_DIRECT): depends on Docker Desktop's file sharing; not provable in tests.

If unanswered I would build the proposed shape.
