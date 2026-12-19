# 354 — Turns per hand-back: 350's Backend run beside 344's

Method: the one used in `347-sizing.md`. Model turns = orchestrator `REPL` calls, counted from the
350 session copy (`350-session-7e7de7ee/log.jsonl`, entries with `origin: main_session`, `log: "REPL"`).
Window: start to `done` (23:33:29 to 23:57:36 UTC, 2026-12-18).

## Preconditions

- Plugin: met. `.claude/epics/token-saving/EPIC.md` records "350 started: installed maestro plugin 0.16.121".
- Session copy: met. `350-session-7e7de7ee/` holds `log.jsonl` (861 lines) and `session.json`.

Both present, so the measurement below was made.

## Turns per hand-back

350's run: backend, frontend, manager review, test, reviewer, scribe. Five agent hand-backs, no loop-back.
344's run (347): seven dispatches, one loop-back.

| Measure | 350 | 344 (from 347) |
| --- | --- | --- |
| Model turns, start to done | 19 | 18 |
| Agent hand-backs | 5 | 7 |
| Turns after a hand-back, before the next dispatch or done | 8 | 15 |
| Per hand-back (that figure / hand-backs) | **1.6** | **2.1** |
| Same, manager review turns removed | 6 / 5 = 1.2 | 13 / 7 = 1.9 |

Breakdown of 350's 19 turns:

- 10 before the first dispatch: setup and judgement, including the dispatch turn. 347's 344 start row was 2, with setup counted as calls, so the start rows are not directly comparable.
- 1 wait turn while the test agent ran (23:49:09). It is listed apart and not counted per hand-back.
- 8 after hand-backs: backend 1, frontend 4 (2 of them manager review), test 1, reviewer 1, scribe 1 (`done`).

Note: 347's table rows sum to 17, against its stated 18. This note does not correct 347's figure.

## Interruptions (listed apart, excluded from the per-hand-back figure)

- Manager questions: none in the log.
- Host refreshes: none in the log.
- The log records no user or manager messages, so "none" means none recorded, not proven absent.
- Manager review (`review-request` 23:46:12, `review-verdict` and `plan-step` 23:46:24): a plan step, not an interruption. Kept in the 19 and shown apart in the table above.
- Landing and approval turns after `done` (from 23:57:39): outside the window.

## Next-action hook per hand-back

| Hand-back (log ts) | `settled_runs` key time | Next orchestrator action | Hook fired? |
| --- | --- | --- | --- |
| backend 23:43:15.0 | 23:43:17.8 | dispatch frontend 23:43:21.9 | yes |
| frontend 23:45:55.1 | 23:45:58.4 | git status 23:46:01, then manager review 23:46:12 | yes |
| test 23:51:56.9 | 23:52:01.9 | dispatch reviewer 23:52:06.9 | yes |
| reviewer 23:54:30.9 | 23:54:34.4 | dispatch scribe 23:54:39.4 | yes |
| scribe 23:57:31.5 | 23:57:34.4 | handoff-issues and done 23:57:36 | yes |

Source used: `session.json` `settled_runs` (five keys, one per hand-back, each written after its hand-back
entry and before the next orchestrator call), plus `log.jsonl` (no orchestrator `next`, `resume-target` or
`handoff-issues` call before `done`; `plan-step` only for the manager review).

Measured: the five `settled_runs` keys and their times; the absence of `next` calls in the log.
Inferred: that the settling was done by the UserPromptSubmit hook. `settled_runs` shows a run was judged,
not which hook judged it. The other writer (`maestro-task-status.cjs` `next`) is not the source, since
the orchestrator never called `next` and every label was `success`.

## Stronger source: orchestrator transcript

Not reached. The Claude Code transcript for the 350 session is not on this machine: there is no
`/home/worker/.claude/projects/` entry for `maestro-task-350`, and `/Users/samueldaigle/.claude/projects/` does
not exist here. The hook question therefore stays inferred from the session copy.
