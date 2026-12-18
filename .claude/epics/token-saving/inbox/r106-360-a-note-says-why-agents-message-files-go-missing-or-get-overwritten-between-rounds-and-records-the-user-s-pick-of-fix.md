# Report r106: 360-a-note-says-why-agents-message-files-go-missing-or-get-overwritten-between-rounds-and-records-the-user-s-pick-of-fix.md

- Task: 360-a-note-says-why-agents-message-files-go-missing-or-get-overwritten-between-rounds-and-records-the-user-s-pick-of-fix.md
- Written: 2026-12-18T23:03:28.418Z
- From session: token-saving-360

Outcome: task 360 done. One new note, .claude/maestro-tasks/notes/360-agent-message-files-missing-or-overwritten.md, gives the causes of p018 (payload retired before re-read) and p031 (round 2 overwrote the one-slot lane file `<sender>.1.md`, handoff-channels.ts:213-215) with file and line. It separates the refused read (no Maestro hook refuses Reads; likely a sandbox scope refusal, an inference) from the missing and the overwritten files, ranks three fix options with cost and risk, and records the user's pick: option 1, per-round file names (q023). No code, plugin or version change.
Commit: 76a630821522aa14648892fd45f91fb83b496609 on task-360. Run on it: nothing to type-check or test (docs only). Full verification left to the landing.
Findings: which retire path removed p018's file, and whether p031's "refused" was a sandbox denial, cannot be settled from the record; the note lists both as open questions.
Post-mortem: p039 (the approval guard refused @scribe's REPL write of a plain note; it passed with the Write tool).
Suggested ticket: a follow-up task to build per-round lane file names (option 1).
Merge: my default-branch merge turn is still to come; no version rule applies (nothing under plugins/).
