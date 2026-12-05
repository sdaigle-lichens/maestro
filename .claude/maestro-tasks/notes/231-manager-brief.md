## Goal
Three fixes from the 228 post-mortem: (1) the approval guard's text checks are off in a Docker worker, decided by the guard itself from the container's protections; (2) inline-code flags no longer make the next word a script to read; (3) the merge's ignored-paths check skips node_modules at any depth.

## Deviations
- Part 1 follows the manager's r087 answer: no environment variable or marker. The checks turn off only when the approvals folder refuses a write-access test and the signing key is unreadable. Either one failing or not checkable keeps them on.
- Ticket check (a) does not hold as written: the gate verifies signatures only on user records. Manager records are unsigned and are protected in a container by the read-only mount. Recorded in the skill notes.
- The new tests are not written yet (the backend agent could not write that file); the test step writes them, including a host worker never accepting an unsigned manager record.
- Mirrors are stale until the user runs the refresh command on the host.

## Decisions
- Check (b) holds: the manager-only commands write only the approval record, the pending-escalation file and the stale-record removal, never the epic state file.
- Known limit: the epic CLI's container refusal reads an environment variable; the recorded-manager check from 228 is what holds on the host.
- The user approved the part 1 edit in their own words.

## Touches
approval-guard.ts, worktree-footprint.ts, the hooks sub-concept of maestro-architecture, the task-claims sub-concept of task-queue, plugin.json (0.16.16), regenerated epic and session libs.

## Sibling impact
Tasks 232 and 233 touch the same files: whoever merges second rebases and takes the next patch version.

## Questions
None.
