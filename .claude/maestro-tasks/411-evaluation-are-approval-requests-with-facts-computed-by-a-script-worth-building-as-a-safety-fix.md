# Evaluation: are approval requests with facts computed by a script worth building as a safety fix

Implement the following vertical slice. When complete, ensure every acceptance
criterion below is met.

## What to build

An evaluation that ends in a written recommendation: build, build a smaller part, or don't build. It changes no code, no published file and no version. The user asked on 2026-12-26 to continue this evaluation later.

**The idea.** Today a worker writes its approval request as free text, and the manager types the changed paths and the test result into the approve command. The check that sends a change to the user sees only what the manager typed, so a path left out is never escalated. In the proposed form, a script computes the changed paths and the checkable facts, the request carries them in fixed fields, and the host computes the paths again before it approves.

**What is known (plan review, 2026-12-26).**
- It is a safety fix, not a token saving: it removes few or no turns, and may add stops for the user, because paths that are left out today would be escalated.
- The merge stop already computes its paths from git on the host. Reuse that, or limit the idea to the commit stop.
- What the paths are compared with differs per stop. Commit: the worktree against HEAD, untracked files included. Merge: the branch against the merge base. Human review: not decided.
- A host computation reads a worktree the worker can write. It must resolve git's folders from the main checkout, neutralise hooks, filters and the file monitor, and refuse on any failure. It protects against honest omissions; it is not proof against a hostile worker.
- The request needs a value for 'no tests apply', and the design must name which approval routes and stops it covers.
- In the token-saving epic, 51 of 55 tasks touched paths on the sensitive list. That epic works in the plugin's own repository, so an ordinary project may differ a lot.

**Questions to answer.** (1) How often did a manager's typed paths leave out a sensitive path that git shows? Use past epics' request reports and git history. The approval records themselves may be unreadable from the session: say so instead of guessing. (2) How many extra user stops would the fix have caused? (3) What is the smallest version that closes the gap, and can it reuse the merge stop's computation? (4) Does it overlap with the merge turn hand-over record, once that has landed? (5) Do the numbers hold in an epic of another project, if one is available?

## Acceptance criteria

- [ ] A note in the task notes folder answers the five questions, with the method, the counts and what could not be measured
- [ ] The note gives one recommendation (build, build a smaller part, or don't build), its cost in extra user stops, and what would change it
- [ ] If the recommendation is to build, the note holds a draft ticket naming the stops and routes covered, the diff used for each stop, the value for 'no tests apply', and the guard rules the host computation follows; the ticket is written only after the user agrees
- [ ] The outcome is recorded in the token-saving epic's EPIC.md in one line, or given to its manager to record
- [ ] No code, published plugin file or version is changed

## Touched surfaces

- .claude/maestro-tasks/notes/ (one new note)
- .claude/epics/token-saving/EPIC.md (one line)
- Reads only: manager-approval.ts, merge-trust.ts, maestro-epic.cjs, past epic inboxes
- parallel OK with the merge turn hand-over task: no shared file is written. Better run after it, so question 4 can be answered from landed code

## Blocked by

None — can start immediately
