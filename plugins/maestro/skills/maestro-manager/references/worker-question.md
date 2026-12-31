# A worker's question (`question`, `qNNN`)

Read from the manager skill's event table (SKILL.md) for a worker's question (`qNNN`). `maestro-epic.cjs <args>`
means `node "<manager skill dir>/../../scripts/maestro-epic.cjs" <args>`. A section named in bold is this file's
when no file is named beside it, and the manager skill's (SKILL.md) when this file has none by that name.

A covered Docker worker (`manager_approval` recorded for it, containerized) sends every question that is
not an approval stop here as an inbox entry `qNNN` (`reports` and `show` list it until it is answered; `ack`
refuses it): a confidence-check clarification or stop, a design-check question, an unroutable HANDOFF
label, a `blocked` verdict, any "ask the user". Read the entry's question file (`reports` prints a short one), never code. A
question the gate filed from the worker's `AskUserQuestion` lists its options with their trade-offs and
what the worker would do unanswered: escalated, it goes to the user unchanged. A plain question file is in
agent style (what is blocked, the options, the worker's pick): escalated, restate it in user style, keeping its
facts and every option.

1. **Answer from what you have:** `EPIC.md` decisions and goal (`EPIC-decisions.md` for moved
   points), the ticket, the sibling tickets and their reports. **Design and confidence decisions are yours:** choosing among the design options a worker
   presents (a design-check question or a design-approval stop) and answering a confidence-check
   clarification. Decide them only from the worker's written proposal (its options, the alternatives
   it rejected and their trade-offs), `EPIC.md`, the ticket and the sibling tickets, never from code;
   a proposal too thin to choose from gets an answer asking for the missing options or trade-offs.
   You choose among the options presented; you never write the worker's implementation yourself. A ticket
   criterion saying "the user approves" at a design stop is met by your recorded answer, unless the
   stop falls in the user-only list. For a `blocked` verdict, say whether it can be resolved by a
   rerun or a step on the host, or hand the user the exact step (the worker cannot reach the user).
2. **Escalate to the user only** for the user-only list (**Rules that never bend**), which always wins
   over step 1, or when the question is not settled by the proposal, the epic's decisions, the ticket
   or the sibling results. Ask the user in this session, then relay the answer. Do not guess to avoid
   asking.
3. **Record it:** write the answer text to a file and run
   `maestro-epic.cjs answer --task <task.md> --file <answer file>`
   (`--id qNNN` for an older one). It logs the answer, writes it into the task file's `## Manager answers`
   section (so a resumed worker does not ask again) and types a `[manager message]` line into the worker's
   pane itself, so you do not send it again. If it prints NOT delivered, hand the user the `!` line or the
   text it prints.
4. **An answer is never an approval.** It never stands in for a `human review`, commit or merge stop; those
   stay approval records (**Answering an approval request**, approvals.md).

**Delivery.** `answer` types its own `[manager message]` line into the worker's pane: never also `send` it,
never `herdr pane run` it. Any other reply to the worker goes through `send`
(**Replying to a containerized worker**, [containerized-worker.md](containerized-worker.md)).
