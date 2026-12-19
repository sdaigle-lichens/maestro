# Report r166: 369-maestro-update-offers-the-sandbox-read-entry-for-the-claude-launcher-so-the-docker-worker-image-check-can-answer.md

- Task: 369-maestro-update-offers-the-sandbox-read-entry-for-the-claude-launcher-so-the-docker-worker-image-check-can-answer.md
- Written: 2026-12-19T15:03:16.583Z
- From session: token-saving-369

# Task 369 done — claude-launcher sandbox read opt-in

Outcome: done, committed on task-369 at 049716685e4244bec926bb28ebd27ff961468a6c (base 7b9e700b). Ready for the merge turn.

Commit 04971668: affected tests run on the identical tree before commit — sandbox-allow-script, sandbox-allow-user-settings-309, parity: 3 files, 160 passed; just check passed; lint-file on the script and test file exit 0. Full verification left to the landing (the tested run of the merge turn).

Acceptance:
- --claude-launcher opt-in (absolute allowRead entry for the claude PATH resolves to, only under $HOME; idempotent apply; remove takes only its own; user entries untouched): done, 21 tests.
- Decline / ask-again records and dry-run ask verdict: done, tested.
- maestro-update offers it only for worker_runtime docker when missing: one passage in the skill; install sandbox reference lists it.
- Host check: q029 — after --apply --claude-launcher, `claude --version` answers inside the manager's sandbox (2.1.353); target version folder already readable, no versions-parent entry needed.
- plugin.json 0.16.128 -> 0.16.129; no generated lib or .claude/scripts mirror changed (parity green), so no refresh:runtime.

Findings (non-blocking, from the reviewers):
- The entry is recognised by the current launcher path only: a moved launcher leaves a stale entry on --remove/uninstall (herdr matches by shape).
- Inside the sandbox, a hidden home PATH folder ahead of a claude outside HOME is reported as the launcher; a Yes then applies nothing and clears the decline, so the next update asks again.

Version rule for the merge turn: every change under plugins/maestro/ bumps plugin.json patch; 365 takes 0.16.129, so re-bump to the next patch after the default branch's version.

Post-mortem: clean session, nothing recorded.
Suggested ticket changes: none. Possible follow-up: recognise the launcher entry by shape (path ending /claude under $HOME/.local/bin etc.) so a moved launcher's entry is still removed.
