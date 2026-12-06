# Report r018: 250-a-worker-under-manager-approval-asks-its-manager-its-clarifying-questions-instead-of-the-user.md

- Task: 250-a-worker-under-manager-approval-asks-its-manager-its-clarifying-questions-instead-of-the-user.md
- Written: 2026-12-06T22:16:54.715Z
- From session: manager-worker-messaging-250

Done report: task 250-a-worker-under-manager-approval-asks-its-manager-its-clarifying-questions-instead-of-the-user.md

Outcome: implemented. Covered Docker workers send non-approval questions (including an unroutable HANDOFF label and a blocked verdict) to the manager as qNNN inbox entries via maestro-epic.cjs question/answer/answer-check; the answer is written into the task file's ## Manager answers section; a new PreToolUse hook on AskUserQuestion (maestro-worker-question-gate) refuses a non-approval question in a covered worker and names the commands. Host and uncovered workers are unchanged. Manager skill, orchestrator template and dev skills updated.

Commits on task-250: 9579cb98e03d184b5d5a06cc388b0e7df30dc73e (feat) and 23ebf38d7fe1c8f636f6163d2e0e76a622da29e0 (refreshed mirrors).
Verification: on 23ebf38 (HEAD), just verify exit 0; apps/maestro 304 files, 5996 passed, 14 expected fail, 6 skipped, 0 failed. Full suite green; parity test green.

Plugin version: 0.16.26 (249 takes 0.16.25), per the manager's note. Merge waits for 249: rebase onto the default branch after 249 merges and re-check the version then.

Findings: the @backend step ended once without a HANDOFF line (resumed, fixed). The @scribe wrongly said plugin.json was already 0.16.26 (it was 0.16.25; set by me). The reviewer could not byte-compare the generated lib in the sandbox; the host refresh rebuilt it and parity passes. @scribe noted updating-maestro's stand-down counts ("ten of thirteen") may be one hook short; left unchanged.
Post-mortem notes: none beyond the above.
Suggested ticket changes: none.
