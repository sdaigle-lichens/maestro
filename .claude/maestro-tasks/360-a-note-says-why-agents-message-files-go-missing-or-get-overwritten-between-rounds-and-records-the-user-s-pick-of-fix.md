# A note says why agents' message files go missing or get overwritten between rounds and records the user's pick of fix

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

Post-mortem items p018 and p031 (token-saving): a loop-back defect payload was retired before the resumed agent re-read it (p018); in another run the cold reviewer's round 2 wrote the same file name as round 1, and both reviewers reported a payload read as refused or missing (p031). The user asked only to explore this. The current design documents both behaviours as deliberate (the lane writes overwrite one slot by design; delivered files are retired, never deleted), so this task writes a note and changes no code. The note gives the cause of each event with file and line, tells the refused read (a guard, scope or permission refusal) apart from the missing and the overwritten files and names the hook or rule that refused it, ranks two or three fix options with their cost and risk (for example per-round file names, readers pointed at the retired copy, retiring later, or injection only with no re-read), gives a recommendation, and asks the user to pick one. The user's pick is recorded in the note; the chosen fix becomes a later task. No plugin change, no version bump.

## Acceptance criteria

- [ ] A note under .claude/maestro-tasks/notes/ names the cause of each of the two events with file and line.
- [ ] The note separates the refused read from the missing and the overwritten files, and names the hook or rule behind the refusal.
- [ ] Two or three options are ranked with cost and risk, with a recommendation, and the user's pick is recorded in the note.
- [ ] No code, plugin or version file changes.

## Touched surfaces

- .claude/maestro-tasks/notes/ (one new note)
- no plugin, version or generated files: parallel OK with every task

## Blocked by

None — can start immediately

## Manager answers

The manager answered these questions of yours. They are settled: do not ask them again. An answer is never an approval.

### q023 (2026-12-18T23:02:10.337Z)

Question:

> # Task 360: which fix should the follow-up task build? (user's pick)
>
> The note /Users/samueldaigle/Documents/gits/maestro-task-360/.claude/maestro-tasks/notes/360-agent-message-files-missing-or-overwritten.md explains p018 (a loop-back payload was retired before the resumed agent re-read it) and p031 (round 2's lane file overwrote round 1's; "refused" is most likely a sandbox scope refusal, not a Maestro hook). The ticket asks the user to pick one fix. The chosen fix becomes a later task. This task changes no code.
>
> Options:
> 1. **Per-round file names** (`<sender>.<round>.md`) — recommended. It fixes both p031 and p018 and reuses the `.N.md` read support that already exists. Cost: medium (laneFor, writeStamp, route text, loop-back tests). Risk: a lane holds several files per sender, so delivery needs a rule to pick the newest for the run.
> 2. **Point readers at the retired `.consumed/` copy.** Cost: low. Risk: it fixes p018 only. Copies age out after 14 days or at session end, and the overwrite (p031) remains.
> 3. **Retire later** (at the start of the next round instead of the receiver's stop). Cost: medium. Risk: changes the deliver-once design, and a cold re-run could deliver twice.
>
> If unanswered I would record option 1 (the recommendation).

Answer:

> The user picked option 1: per-round file names (<sender>.<round>.md). Record it in the note as the user's pick (user, 2026-12-18, via the manager); the fix becomes a later task, nothing is built here.
