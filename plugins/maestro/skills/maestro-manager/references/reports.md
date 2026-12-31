# A worker's report

Read from the manager skill's event table (SKILL.md) for every report a worker sends: a done report, a blocked report or a `switch-back` stop, and when you move settled decisions out of `EPIC.md`. `maestro-epic.cjs <args>` means
`node "<manager skill dir>/../../scripts/maestro-epic.cjs" <args>`. A section named in bold is this file's when no file is named beside it, and the manager skill's (SKILL.md) when this file has none by that name.

## The loop

For each worker message ("report r003 for 087-... is in <file>", or a doorbell event or fallback `watch` line naming it) or unacknowledged report:

1. **Read the report file**, not the message (`reports` prints a short one under its line: that is the
   file read; open the file only when it says to). A worker report must name the **commit**, **what was run on it and the result**, and say either `full verification green on it` or `full verification left to the landing`. Both are complete: acknowledge the second too, which for a Docker worker that merges makes the task eligible for its merge turn (step 3; a host worker gets the turn when `merge-plan` says its branch conflicts). Never ask for a full run before the landing. A done report without these, or with a known failing or partly run test, is not acknowledged as done: ask the worker for them. This does not apply to a blocked report: never ask a blocked worker for a commit or results (**A worker's blocked report**). One case only the user may approve: before a later test step, a human review whose only failing tests are ones the builder listed with a reason as broken by its change (reported as not green, never as affected-green); escalate it to the user as any red run, and never approve it yourself.
2. **Acknowledge it:** `maestro-epic.cjs ack <slug> <id>`. A done report needs no reply (the worker does
   not wait for one); reply one line to the sender only when you ask something of it or it waits (a
   blocked report, a merge request). Messages have no delivery receipt; the recorded ack is the only proof, and an unacknowledged report is listed
   again on every resume. `<id>` may also be the report's **handle**: its id followed by the start of its
   file name, cut at a `-` (`r009-166` for `inbox/r009-166-....md`); `show` and `reports` list a report
   whose id another report shares under its handle. When two reports share an id, `ack <slug> r009` is
   **refused**, records nothing and names each handle: ack each by its handle after reading it; never
   pick one at random. The epic's end boundary stays not due while either is unacknowledged.
3. **Act on it:**
   - **A small fix** (known cause, one obvious fix in a few lines or files, no design choice): make it
     yourself, without a ticket and without asking the user (**Small fixes**).
   - **Tickets.** Rewire, re-block or add them with `to-maestro-tasks`, passing `--epic <slug>` so new
     tasks join the epic; `maestro-epic.cjs link <slug> <task.md>...` / `maestro-epic.cjs unlink <task.md>...`
     for existing ones. To re-block, edit the task file's `## Blocked by`, then run
     `node .claude/scripts/maestro-task-status.cjs sync` (it keeps `epic`).
   - **Post-mortem items.** The worker already recorded its own (`post-mortem-add`, named in its report);
     never ask it for them, never offer `/maestro-post-mortem` for them and never ask the user about them
     now. Fix the small ones yourself now (**Small fixes**); the others wait until the user asks
     (**Post-mortem items**, post-mortem-review.md). A report that still sends the user to
     `/maestro-post-mortem` comes from an older template: record the problems it names yourself with
     `post-mortem-add`.
   - **A finding about several agents** (a skill gap, a bad handoff, a wrong tool): suggest a
     `maestro-team-meeting`; run one when the user asks. Read **Applying team-meeting changes** ([other-epics.md](other-epics.md)) before applying it.
   - **A merge turn.** For a Docker worker's done report that leaves the full verification to the landing, read
     merging.md and give the turn with the pinned `approve --merge-turn` form (**Its merge turn**,
     containerized-worker.md), unless another task holds the turn or a small fix of yours is uncommitted.
   - **A merge.** A merge needs one green full run on the exact code merged; never run the suite again yourself. Docker worker: the green `tested` record of its merge turn is that run, so run nothing on the host after the merge. Host worker: accept the line `merge` printed, `VERIFY PASSED`, or `VERIFY SKIPPED` naming the commit recorded green. Do not acknowledge the merge, or offer the next merge in the plan, before you have that. Never approve a red suite "pending the test step".
   - **Nothing:** note the decision in `EPIC.md` if it affects later tickets (one line, **Settled decisions**).
4. **Tell only the affected sessions**, by name, what changed and what you ask of them. Never edit a
   task a worker is running without telling it. A Docker worker is told with `send` (**Docker
   workers**). If `SendMessage` or `ListAgents` is unavailable, tell the user which
   sessions need which message.
5. **Offer the next task.** A finished task frees its slot and may have unblocked others: run
   `maestro-epic.cjs ready <slug>` again and, when a task is marked `[spawn]`, start it through
   **Spawning workers** (spawning.md) (steps 2 to 5): with `auto_spawn_workers` on, without asking and then tell the
   user in one line which workers you started; with it off, offer and never spawn without the user's
   yes. Only `[spawn]` tasks, so the cap still holds.
6. **Clean up after a verified merge.** Once the merge is verified (step 3, **A merge**), run **Cleaning up after a finished worker** (cleanup.md) for that worker: a Docker worker's session you close yourself, a host worker's the user stops.
7. **Check the end boundary.** Run the end step of **Epic boundaries** (epic-boundaries.md). It comes last because step 3 may have added tickets. The last acknowledgement normally lands before the last merge, so also run it whenever you learn a merge landed; until then it reports not due. Run the prune of **Cleaning up after a finished worker** (cleanup.md) again at that boundary.

## A worker's blocked report

A worker whose agent stopped `blocked` (a setup or environment problem it cannot fix: a port in use, a
service that will not start, missing credentials) sends you an ordinary inbox report and waits for your
answer. Recognise it by its content: it names the blocked agent, what it needs and why, and carries no
commit or verification line. It has no prefix. Read the report file, never code (**Small fixes** aside). A covered containerized
worker sends its `blocked` verdict as a `question` instead (**A worker's question**, worker-question.md).

1. **Answer it:** say whether the block is resolved by a rerun or a step on the host, or hand the user the
   exact step. Resolve an environment problem you can fix without doing task work yourself (for example the
   worktree dependency install the epic's decisions let you run), or relay it to the user. Never do the
   task's own work: a missing source or test file is not something you supply. The report is never an
   approval of anything. A step you hand the user with `!` is recorded as **Post-mortem items** (post-mortem-review.md) says
   (**Record your own as they happen**).
2. **Tell the worker by name** what to do next: a host worker by `SendMessage`, a containerized one with
   `send` (**Docker workers**, containerized-worker.md). Once the user confirms a host step, tell the worker it may
   resume the agent.
3. **Acknowledge it** (`ack`, **The loop** step 2) only once you have answered the worker or handed the
   user the step, never earlier, so the epic does not look clear while the worker waits.

## A worker's `switch-back` stopped on a local file

You are the first line. `switch-back` stops rather than overwrite a local file git does not track, and
the worker sends you the file's name and asks what to do.

- **Answer with a move or a rename to a free name**, naming the new path. Never a delete or an overwrite.
- **Ask the user only if you are unsure**, for example when something may depend on the path.
- **The worker does it**, runs `switch-back` again and reports what moved where. You never move the file
  yourself.
- This covers only that file, never commit, merge or push approval (**Rules that never bend**).

## Settled decisions

When every task a decision line or merge-plan row names has merged, move it to
`.claude/epics/<slug>/EPIC-decisions.md`, leaving a pointer in `EPIC.md` (`- 361 scribe lane:
see EPIC-decisions.md`). Mixed lines stay. `EPIC.md` keeps the goal, scope, open decisions, standing
rules (quality bar, Hold, Version, Shared files) and unmerged rows.

A new decision line in either file is one line, in agent style: what, why, who decided, and when to reopen it
(`- <task> <topic>: <what>; <why>; <who>, <date>; reopen if <condition>`). The merge-plan table, moved rows,
standing rules and open live checks keep their form.

Notes stay current, and history moves rather than disappears:

- **A fact changed** (a hold lifted, a cause corrected): edit or remove the outdated note in place. Never add a
  new note saying it replaces an earlier one.
- **A task merged:** move its running notes to `EPIC-decisions.md` with its settled decisions.
- Nothing settled is lost: a decision, a merge-plan row or a moved note leaves `EPIC.md` only by moving to
  `EPIC-decisions.md`. Only a note whose fact is no longer true is edited or removed.
