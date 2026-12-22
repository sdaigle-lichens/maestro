# Question q065: 395-the-orchestrator-takes-the-cold-review-step-after-the-manager-review-and-a-malformed-hand-off-label-is-caught.md

- Task: 395-the-orchestrator-takes-the-cold-review-step-after-the-manager-review-and-a-malformed-hand-off-label-is-caught.md
- Question file: /tmp/claude-501/395-refresh-question.md
- Written: 2026-12-22T16:42:01.451Z
- From session: token-saving-395

# 395: host refresh needed before the commit stop (land-the-task step 5)

Please run this on the HOST (relay to the user if needed), exactly:

    ! pnpm --dir /Users/samueldaigle/Documents/gits/maestro-task-395 refresh:runtime

Why: 395 changes plugin scripts, generated libs and the template SKILL.md. A refresh run earlier inside this container rebuilt the libs and copied the .claude/scripts mirrors and the rendered STEPS (parity tests now green, 91/91), but failed with EBUSY on the read-only .claude/settings.local.json mount, so the settings-hooks merge, the HANDOFFS render and the hook-registration strip did not run. Recorded as post-mortem p123.

What I do once you confirm it ran: re-run the parity test and the affected tests (not the full suite), then file the commit approval request. If unanswered: I wait; I do not commit without the refresh.

Note for the commit/merge stops: the diff touches .claude/scripts/** and .claude/skills/** (scribe docs) and the plugin template SKILL.md, so it is a host-run change and a skills change, which need the user's recorded answer.
