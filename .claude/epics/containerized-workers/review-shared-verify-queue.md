# Plan review of draft-shared-verify-queue.md (2026-12-12)

Twelve findings from the plan reviewer. Only the planner answers are kept here, not the reviewer text. Nothing is applied to the draft yet: waiting for the user.

## Planner's answers

- **F1: agree.** Add the root `justfile`; `just verify` and `just test` must show the waiting line while they wait. The silent wait inside the host's `merge` is listed as a known limit.
- **F2: the user decides.** The planner recommends (a): refuse a second full run from the same checkout at once, and say to wait for the first.
- **F3: agree.** One full run at a time until every open worktree has the change; the done report lists the worktrees that still lack it. If 288 merges before this ticket starts, only 252 is concerned.
- **F4: agree.** "Existing behaviours kept, tests adapted"; no test touches the real queue; the test file passes alone and inside `just verify`.
- **F5: agree.** Use the proposed wording, with `worker-lock.ts` as the pattern, without its process-id check.
- **F6: agree.** Judge by a heartbeat watched for one stale window, change the "taken over at once" test to match, and leave the two-container proof to the host check.
- **F7: agree.** The host check also covers one sandboxed host session with a Docker worker, then the user's terminal.
- **F8: agree.** Name a queue folder under `.claude/logs/`; drop the `.gitignore` line.
- **F9: partly.** The app's own full `just test` and `just verify` recipes join the queue. Direct `pnpm` runs, lint and check before the turn, and a second clone are listed as known limits.
- **F10: partly.** Correct the line about 288 as proposed. The note to worker 288 is needed only if this lands before 288 merges.
- **F11: agree.** Add the criterion on a symlinked folder and on bounded holder text, and say that a worker can hold the queue and that `MAESTRO_VERIFY_SLOTS=0` is the way out.
- **F12: agree.** Name the test-maestro reference as the place for the docs, with a criterion.

## After the one response round (2026-12-12)

No finding is disputed. The user agreed to F2(a). F9 and F10 were accepted with wording changes. New finding F13: a
refusal seen by `merge` or 288's `tested` would be reported as failed tests, so only the `just` recipes refuse and a
direct `pnpm verify` or `pnpm test` waits. Planner: agree. All of it is now in the draft.
