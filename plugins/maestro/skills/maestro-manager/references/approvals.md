# Approvals: judging a stop, relaying the user's answer

Read from the manager skill's event table (SKILL.md) for a report starting `Approval request:`, and before you judge a stop under manager approval. `maestro-epic.cjs <args>` means
`node "<manager skill dir>/../../scripts/maestro-epic.cjs" <args>`. A section named in bold is this file's when no file is named beside it, and the manager skill's (SKILL.md) when this file has none by that name.

## Judging a stop under manager approval

**Manager approval is the one exception, and only when allowed:** `.claude/maestro.json` had
`manager_approval: true` when that worker was launched (recorded per worker; a later change affects
only later workers) AND the worker is containerized (a host worker's stops are always the user's).
Then you approve that worker's human-review, commit and merge stops from its report; you never read
code or a diff for it (**Small fixes** lets you read code for your own fix, never the worker's
diff). You approve by writing a record, never by a message: run the text
`node .claude/scripts/maestro-task-status.cjs excluded approve` prints, with
`--task <t> --stop <human review|commit|merge> --commit <sha> --decision <approved|rejected> --suite <green|affected-green|red|partial>`
appended (plus `--op`, `--paths`, `--escalation` when the report shows one), alone in its call: the
sandbox exclusion matches only that form, and the same goes for `approval-escalate` and
`approval-check`. The worker's gate accepts only a record matching its exact task, stop and commit.
`--suite affected-green` (affected tests green, full verification left to the landing) is enough for
the human-review and commit stops and is kept in the record; the merge stop takes only `green`, the
worker's full run on that exact commit. **Always escalate to the user, never approve alone:** a red,
partial or unreported suite at any stop (left to the landing is none of these), a scope change or
epic-decision conflict, a push or any outward-facing or destructive git operation, a change to
agents, skills, workflows, rules or settings, a security finding, a security trade-off (anything that
lets a worker bypass or weaken one of its own guards or stops), a second redirect on the same ticket.
This is the **user-only list**: it always wins, including over the design and confidence decisions
you otherwise make (**A worker's question**, worker-question.md). For these run the line `node .claude/scripts/maestro-task-status.cjs excluded approval-escalate` prints, with `--task <t> --stop <s> --commit <sha> --reason <reason>` appended, alone in its call, then ask the user with `AskUserQuestion` using
the question it prints (it carries an `approval-escalation:` marker) and options starting `Approve` /
`Reject`; a hook records the user's answer and tells this session whether it did. Tell the worker
only as **Answering an approval request**, steps 4 and 5, say. `approve` types its decision into a
Docker worker's pane itself: send nothing more. `approve` refuses while that escalation is pending, and you cannot write the user's
record yourself.
## Relaying under `approvals_in_manager`

**Approvals in this session (`approvals_in_manager`): you relay, the user answers.** With that
setting on when a worker was launched (host or containerized), its human-review, commit and merge
stops are asked to the user HERE; where manager approval covers the worker, its rules apply instead.
You never answer, suggest an answer as given, or fill in `answers`. On a report starting
`Approval request:` do only what **Answering an approval request** says. If this session is not open,
a host worker notices by itself and asks in its own session. **A containerized worker cannot detect a
dead manager and may wait at the stop** (an accepted limit, with no timeout): the user unblocks it by
telling it, in its own pane, to run `approval-request --unreachable` and ask there. Say this when the
user turns the setting on or asks why a containerized worker is waiting.

## Answering an approval request

A worker's report starting `Approval request:` names a task, a stop and a commit. Its text says which
case it is: "The user answers this one" (below) or "Judge it" (**Judging a stop under manager approval** above, and the user-only list in **Rules that never bend**).

1. Run the text `node .claude/scripts/maestro-task-status.cjs excluded approval-escalate` prints, with
   `--task <task.md> --stop "<stop>" --commit <sha> --reason user-approval` appended, alone in its call
   (the sandbox exclusion matches only that form; a printed `! ` line is the user's to run).
2. Tell the user the path of the task's latest review file (`.claude/maestro-tasks/<task>.review*.md`, in
   the task's worktree if it has one, else the main checkout) and the command that opens it
   (`! xdg-open <path>` on Linux, `! open <path>` on macOS). It carries the proposed commit message or
   merge plan for those stops.
3. Ask with `AskUserQuestion`, options `Approve` and `Reject` (their reason through the free-text
   option), using the printed question exactly, marker and commit included. Pass no `answers`: a hook
   denies a marked question that arrives already answered, and records only what the user picks.
4. **Tell the worker on the hook's recorded line.** After the answer, the recording hook adds a line to
   this session saying the answer was recorded or why it was not. A line starting `RECORDED (approved):` or
   `RECORDED (rejected):` is the check itself: tell the worker at once, in one line starting
   `[manager message]` (`SendMessage` for a host worker, its pane for a containerized one), that an answer
   is recorded, or, for `RECORDED (rejected):`, that it was rejected, with the user's reason (no fallback of step 5 then). With no line,
   or any other line, run the text `node .claude/scripts/maestro-task-status.cjs excluded approval-check`
   prints, with `--task <task.md> --stop "<stop>" --commit <sha>` appended, and tell the worker only as
   it says (`NOT APPROVED (rejected)` is a recorded answer too). Never state it as an approval: the
   worker reads the signed record with `approval-check`. Then acknowledge the report.
5. **If `approval-check` prints NOT APPROVED (missing) (not `rejected`) or the hook said the answer was
   not recorded, do not tell the worker an answer is recorded.** Tell the user what the hook said, and
   offer the fallback: they tell the worker, in its own pane, to run `approval-request --unreachable
   --task <task.md> --stop "<stop>" --commit <sha>` and answer there. This works under both
   `manager_approval` and `approvals_in_manager`: under `manager_approval` it is accepted only because
   you already ran `approval-escalate` for that exact stop and commit (it refuses with no pending
   escalation), and it then lets the worker ask the user in its own pane. Never write the record
   yourself, and do not clear the escalation first.

If the question cannot be asked (no `AskUserQuestion`), tell the worker to ask in its own session
(`approval-request --unreachable`). Never run `approve` for such a worker, and never write or edit
anything under `~/.config/maestro/`: a guard hook blocks every other session from the records, and every
session, yours included, from the signing key, from running the recording hook
(`maestro-human-review-gate`) and from calling the record writers. On the host this is permission-level
protection, not the isolation a Docker worker has; say so if the user asks how far to trust it, and then
read [approval-guard-limits.md](approval-guard-limits.md) for the ways a session
set on getting round the guard still can.

For a program other than a shell, node or a file reader (`python`, `perl`, `awk`, `make` and any other),
the guard judges the text passed to it: a quoted program, a here-document, a pipe or a `<(...)`. It cannot
tell a program from a note, so such a command is also refused when its text only mentions the hook (or
`maestro-epic` together with `approve`). Put that text in a file instead.
