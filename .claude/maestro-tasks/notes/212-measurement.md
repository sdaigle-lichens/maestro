# Task 212 — measurement: user approvals and `!` hand-offs per merge (before numbers)

Measured 2026-12-11 on main at 53b04166, before any change of task 212. Everything below was counted from what remains; nothing is estimated unless it says so.

## What the numbers cover

| Source | What remains | Used for |
| --- | --- | --- |
| git history, 2026-11-01 to 2026-12-11 | 86 merge commits (`Merge task-NNN`: 30 in November, 56 in December) | how many landings, how many bookkeeping commits |
| `.claude/maestro_sessions/` | 20 folders; 12 hold a log. Only two are manager sessions with merges: eebf4a57 (2026-12-10 to 12-11) and fa5e07a9 (2026-12-06 to 12-10) | merge invocations and prompts around them |
| epic inboxes and `.claude/maestro-tasks/notes/` | 69 files with notes, reports, post-mortem bullets | causes named by workers and managers |

Session logs record tool names only (the command text is cut to about 60 characters, an AskUserQuestion carries no text), so a prompt is counted as an AskUserQuestion in the 20 minutes before a `merge` call, and a `!` hand-off only where the log kept the user's typed `! ...` line. That undercounts: a plain chat answer is not logged.

## Before numbers

Landings that the two manager sessions' logs cover: 2026-12-07 (3 merge calls at 01:06, 02:21 and 14:08; the log cuts the task name) and 2026-12-10 (281, 217, 282). `merge` was called 8 times for 6 landings: two calls were doubles within 4 seconds of each other (217 on 12-10, the 12-07 02:21 merge), i.e. a refused merge asked again.

| Per landing (6 landings in the logs) | Count |
| --- | --- |
| AskUserQuestion in the 20 minutes before the `merge` call | 1 to 2 (mean 1.7: 2, 2, 2, 1, 2, 1) |
| `merge` invocations | 1.3 (8 calls / 6 landings) |
| `!` lines the user typed that the log kept | none for a merge; 4 in the two sessions in total (2 `ls` and 1 `rm` of `.git/config.lock`, 1 grep), none a merge step |

The ticket's own figure (5 or 6 user interventions per merge over about 20 tasks) is the sum of the groups below; the logs alone show only the first two, because the rest happen in chat, not in a tool call.

## Grouped by cause

| Cause | Evidence | Share of landings it touches |
| --- | --- | --- |
| 1. Commit approval of the task (one exact commit) | by design, one per task | every landing (not removed) |
| 2. Merge approval | by design, one per task | every landing (kept at exactly one) |
| 3. `merge` refuses on a local change it would overwrite; the user is asked to stash, merge again, pop | notes n003 n004 n005 n012 (stash push, merge, pop by hand; task 203's stash never popped and the Docker settings were lost until 515f7a46), 2 files name "would be overwritten" | at least 5 named landings (185, 190, 192, 203, 258); the two double merge calls in the logs are consistent with it (a refusal, then asked again) |
| 4. Bookkeeping left uncommitted after the merge (landing record in status.json, review brief, epic state.json from `finish-worker`) | 79 hand-made `chore(epic)`, `record ... merged` and `bookkeeping after merging` commits since 2026-11-01 (an upper bound: it also counts epic records not caused by a merge); fc88cbf5 for task 258 is the named case | about 1 commit per landing: this is the largest group |
| 5. `merge` pre-merge bookkeeping commit (209) | 48 `chore: bookkeeping before merging` commits, no prompt | already automatic; not a cost |
| 6. A sandbox-blocked step handed over as its own `!` command (merge, worktree remove, switch-back, `git config.lock`) | 17 inbox/note files mention `config.lock`, 2 mention SANDBOX-BLOCKED; each blocked step is its own `!` | 1 to 3 per sandboxed landing |
| 7. Rebase of a containerized task onto a newer main | 168 files mention rebase; task 210 and 218 (`rebase done in 218's tab, continue` in the log at 2026-12-11 16:30): two asks to the worker, two separate `!` commands | every containerized task whose main moved while it ran |
| 8. Unreadable verification output | 34 files mention VERIFY; `merge` prints about 200KB | every landing (a read cost, not an approval) |

## Which cause dominates

Not overwrite refusals (cause 3) and not blocked steps alone: the most frequent cost per landing is cause 4, bookkeeping the merge writes and leaves uncommitted (about one hand commit per landing), followed by the rebase round trips (cause 7). Both are fixed inside the same design: merge and mark-merged and finish-worker commit their own records, and `merge-plan` reports a task branch that is behind main with its conflicting files.

## Target after the change

One merge approval; at most one `!` line for the sandbox-blocked steps (two when a host rebase has conflicts, with the resolution between them); no maestro bookkeeping left uncommitted; verification printed as a summary and a log path.
