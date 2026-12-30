# 442 manager review, round 2 (direction brief)

Round 2. Redirect note m014: "Mid-turn messages dropped from a worker's chat go against 'same display as the manager's chat': 441, in your base, already shows them, so it is not an SDK limit. Aim: show them, manager's marked as manager's, only a proven human one as the user's. ... Hiding the tab row with no unfinished worker: OK. Host link/size check: OK as a named limit."

## Goal
Unchanged: manager tab + read-only tab per unfinished worker, same chat display (section A).

## How each point was addressed
- Mid-turn messages are shown in worker tabs, for host and Docker workers. They reuse 441's absorbedRows through a new {unclear:true} option in core/manager-absorbed.ts, not a copy.
- Author labels: a proven human message shows as the user's. A message opening with "[manager message]" shows as "From the manager". Anything else is a new "unattributed" row ("Message, sender not confirmed"), never shown as the user's. The manager tab's display and behaviour are unchanged.
- Tests for both authors and the unclear case, Docker and host: briefed to @test, the next step. Not written yet.
- Host link/size check is named as a known limit in the managers-rail skill, and will be in the done report.
- The tab row stays hidden with no unfinished worker.

## Deviations
- None new.

## Decisions
- The unclear-author row type was added to the shared chat components (manager-chat.tsx, worker-chat.tsx, manager-worker-tabs.ts).

## Touches
Adds core/manager-absorbed.ts (441's module, new opt-in option, default behaviour unchanged) to round 1's list. Bundles regenerated, unchanged; no plugin bump.

## Sibling impact
Unchanged from round 1 (445: menu files and the 269/435 tests untouched; 444: additive skill text).

## Proposed commit (commit stop)
Base 6c8fc921, branch task-442. Message:

```
feat(manager): read-only tab per ongoing worker on the manager page (442)

Manager page header gets the manager tab plus one tab per unfinished worker
(epic or lone-task), each showing the worker's conversation through chat
components shared with the manager chat. Worker tabs are read only, with
"Open in herdr" in place of the reply box, options and approval buttons.

- core/worker-conversation.ts (new, guarded): read-only reader by manager key
  and worker name. Host: recorded pane, live herdr pane, session id, with
  refusals. Docker: kept transcript folder through a tolerant line reader
  (no links, 16 MiB cap, malformed lines skipped).
- Authors kept: manager messages, "Launch prompt", proven human messages,
  unconfirmed sender; the manager's own pane is refused.
- Live updates watch the shown workers' panes; only the open tab is read.
- Skills: managers-rail, manager-page sub-concept, guarded-files list.

Task: .claude/maestro-tasks/442-the-manager-page-has-a-tab-for-each-ongoing-worker-showing-its-chat.md
```

Files (22, staged by path): 15 modified (core: agent-sdk, contracts, index, manager-absorbed, manager-page, managers-live-updates, worker-delivery; main: ipc, managers-rail; preload/index; shared/ipc; renderer route manager.$key.tsx; skills: managers-rail SKILL.md, workers-and-landing sub-concepts/manager-page.md, guard-design guarded-files.txt) + 7 new (core/worker-conversation.ts, renderer components manager-chat.tsx and worker-chat.tsx, utils/manager-worker-tabs.ts, 3 test files *-442.test.ts).
Changes skill files (.claude/skills/**), so it needs the user's answer.
Verified: just typecheck pass; just affected-tests 444 files, 11044 passed, 0 failed (tree b9fabac9 = this content); just lint and just check pass (reviewer). Full verification left to the landing (the merge turn's tested run).
Not split: core/contracts.ts (+77, now 3112 lines) and core/agent-sdk.ts (+31). Splitting a shared contracts file is out of scope here and the rule is advice only; suggest a follow-up task.
Plugin bundles unchanged, so no plugin.json bump.

## Proposed merge (merge stop)
Merge task-442 into the default branch at d2e390bea34c33b22ae264b8bde7f2f15c87b797. That is commit fdb2dad7 plus a clean merge of the handed default-branch commit 94517c36, with no conflicts.
Full verification green on it: `tested --base 94517c36` ran pnpm verify, exit 0, 565 test files passed, no SANDBOX SKIPS (log .claude/logs/verify-20261230T041935.log).
Changes host-run files (.claude/skills/**), so it needs the user's recorded answer.

## Questions
- Is it OK that the "[manager message]" prefix decides "From the manager"? It is not proof: another session typing that prefix would show as the manager's, though never as the user's. No reliable sender id was found to check against.
- manager-absorbed.ts (441's code) changed: we plan a guard-design look in the review step. Is that OK?
