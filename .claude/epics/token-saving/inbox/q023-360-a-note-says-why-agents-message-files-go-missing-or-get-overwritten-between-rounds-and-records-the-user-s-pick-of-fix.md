# Question q023: 360-a-note-says-why-agents-message-files-go-missing-or-get-overwritten-between-rounds-and-records-the-user-s-pick-of-fix.md

- Task: 360-a-note-says-why-agents-message-files-go-missing-or-get-overwritten-between-rounds-and-records-the-user-s-pick-of-fix.md
- Question file: /Users/samueldaigle/Documents/gits/maestro-task-360/.claude/maestro-tasks/notes/360-question-pick.md
- Written: 2026-12-18T22:31:45.935Z
- From session: token-saving-360

# Task 360: which fix should the follow-up task build? (user's pick)

The note /Users/samueldaigle/Documents/gits/maestro-task-360/.claude/maestro-tasks/notes/360-agent-message-files-missing-or-overwritten.md explains p018 (a loop-back payload was retired before the resumed agent re-read it) and p031 (round 2's lane file overwrote round 1's; "refused" is most likely a sandbox scope refusal, not a Maestro hook). The ticket asks the user to pick one fix. The chosen fix becomes a later task. This task changes no code.

Options:
1. **Per-round file names** (`<sender>.<round>.md`) — recommended. It fixes both p031 and p018 and reuses the `.N.md` read support that already exists. Cost: medium (laneFor, writeStamp, route text, loop-back tests). Risk: a lane holds several files per sender, so delivery needs a rule to pick the newest for the run.
2. **Point readers at the retired `.consumed/` copy.** Cost: low. Risk: it fixes p018 only. Copies age out after 14 days or at session end, and the overwrite (p031) remains.
3. **Retire later** (at the start of the next round instead of the receiver's stop). Cost: medium. Risk: changes the deliver-once design, and a cold re-run could deliver twice.

If unanswered I would record option 1 (the recommendation).
