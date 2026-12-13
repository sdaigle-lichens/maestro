# Direction brief: task 225, round 1

## Goal

Tighten the orchestrator's Step 3 guidance and two project documents: an agent that stops part-way is
resumed with the remaining work, a `blocked` stop in an epic goes to the manager first, a failed epic
lookup is not "no epic", and documentation is written on final, reviewed code. Text only: no workflow
edge, no new mechanism, no payload-timing rule.

## Deviations

- Part (4): the ticket says it was already done. It was not: the template still said "such as a script
  file the session wrote". That clause was reworded to match the maestro-architecture skill, which the
  criterion allows when the two differ.
- Part (3): the questions paragraph said host workers and workers without `manager_approval` are
  "unchanged". It now says unchanged by that paragraph, so it does not contradict the new `blocked` rule.

## Decisions

- Part (3): a `blocked` stop is sent with the existing `maestro-epic.cjs report` command. A containerized
  worker covered by `manager_approval` keeps using `question`. With no epic, no recorded manager, or (host
  worker) a manager that is not live, the user is asked as today.
- Part (5): the rule is in `plugin-libs-parity`, the skill the backend lists in its references.
- Part (6): the cause of the two 233 flags cannot be told, the evidence is gone. A template gap was found
  and fixed in the existing fallback bullet: what to do when the agent's final message holds no payload.
- Part (1): what "ran out of room" was in 214 cannot be told, the log is gone.
- Part (8): the guard allowed all 9 command forms, through both hook copies, as host and Docker worker.
  This ran the real hook on synthetic input, not a live session.
- Part (9): only an empty result with exit 0 means no epic, in both places of Step 3.

## Touches

- `plugins/maestro/templates/maestro/SKILL.md` (Step 3)
- `.claude/agents/test.md` (project agent, not published)
- `apps/maestro/.claude/skills/plugin-libs-parity/SKILL.md`
- `plugins/maestro/.claude-plugin/plugin.json` (0.16.61 to 0.16.62)
- Still to come: the `refresh:runtime` mirror of the rendered orchestrator. No generated lib changed.

## Sibling impact

- 275 (hand-back gate) and 239 (re-review edge) are in progress beside this one. Part (1) covers only the
  orchestrator's reaction after a stop, and part (7) does not depend on 239's edge.
- Every open plugin task shares the version and the rendered STEPS region: whoever merges second takes the
  next patch version and refreshes again.

## Questions

None blocks this ticket. Follow-ups found, not fixed here (details in `notes/225-notes.md`):

1. `maestro-epic.cjs of` prints nothing and exits 0 when `status.json` is missing or corrupt, or when the
   project folder is wrong, so the part (9) wording cannot catch those cases. The fix is code
   (`readStatusMap` in `apps/maestro/src/core/tasks.ts`).
2. `handoff-issues` could print the payload shape to send to a resumed agent.
3. The manager skill covers a `blocked` verdict only when it arrives as a question, not as a report, which
   is how part (3) now sends it for host workers. Should that line be added in this ticket or a new one?

## Proposed commit (landing, after the rebase onto main 5c8fa13e)

On task-225, on top of eafc2d5e (the work commit, rebased cleanly):

    chore(maestro): bump plugin to 0.16.66 after rebase onto 222 (225)

Files: `plugins/maestro/.claude-plugin/plugin.json` (0.16.65 to 0.16.66) and `.claude/maestro.json`
(`runtimeVersion` 0.16.66 only, stamped by the user's `refresh:runtime`; main's workflows from ef5fa9e5 kept as they are).
Parity, orchestrator-template-commands and refresh-runtime-script: 82 passed on the working tree.
Full verification left to the landing (a `tested` run on the new commit follows the commit).

## Proposed merge

Merge task-225 (0bbd306c) into main (f3209b7a; the branch is 2 bookkeeping-only commits behind, merges clean).
Full verification green on 0bbd306c (base 5c8fa13e), report r006.

    MERGE-PLAN READY, BEHIND 2 main merges=clean
    STEP 1 merge (sandbox-blocked, the user runs it):
    CLAUDE_PROJECT_DIR='/home/superadmin/gits/maestro' node '/home/superadmin/gits/maestro/.claude/scripts/maestro-task-status.cjs' merge 225-the-orchestrator-dispatches-the-test-agent-in-narrow-batches-and-treats-a-stop-without-a-handoff-line-as-missing-not-done.md

No local change is set aside; the merge commits the listed bookkeeping paths (epic inboxes and state, review files, status.json) itself.
The branch changes host-run files (.claude/agents/test.md, .claude/skills/**, .claude/maestro.json).
