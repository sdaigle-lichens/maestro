// `373`: the full instructions of each orchestrator stop, printed by
// `maestro-task-status.cjs stop <name> [--full]` when a run reaches that stop, instead of being loaded
// with the orchestrator skill on every run. Step 3 of the orchestrator template keeps each stop's
// trigger, its first command and the hard rules; the procedure lives here, in one place.
//
// Pure and `fs`-free: `renderStop` takes the context the CLI read (the active task, its epic, the
// approval settings RECORDED for this worker at launch, never the live maestro.json, and the worker
// runtime) and whether this run already printed the stop. The CLI glue is
// `plugin-entries/maestro-stop-instructions.ts`.

import type { SessionPlan } from "./types.js";
import { managerVerdictLineStart } from "./manager-review-label.js";

export const STOP_NAMES = [
  "manager-review",
  "human-review",
  "approval",
  "handoff-issues",
  "blocked",
  "question",
] as const;
export type StopName = (typeof STOP_NAMES)[number];

export function isStopName(name: unknown): name is StopName {
  return typeof name === "string" && (STOP_NAMES as readonly string[]).includes(name);
}

/** The project-copy command that prints a stop's instructions. */
export function stopCommand(name: StopName, full = false): string {
  return `node .claude/scripts/maestro-task-status.cjs stop ${name}${full ? " --full" : ""}`;
}

export interface StopContext {
  /** The session's `active_task`, or null. */
  task: string | null;
  /** The task's epic, or null (no task, no epic, or the tracker could not be read). */
  epic: string | null;
  /** `MAESTRO_WORKER_RUNTIME` is `docker`. */
  container: boolean;
  /** `manager_approval` recorded for this task's worker at launch; null when none is recorded. */
  managerApproval: boolean | null;
  /** `approvals_in_manager` recorded for this task's worker at launch; null when none is recorded. */
  approvalsInManager: boolean | null;
}

const MANAGER_REVIEW = `**Fallback:** no \`active_task\`, \`node .claude/scripts/maestro-epic.cjs of "<active_task>"\` prints nothing and exits 0, the same command exits non-zero (its stderr line says the task tracker could not be read or does not list the task; retry it once first), or (host worker only) its manager is not live in \`ListAgents\` → run this stop as a \`human review\` (\`node .claude/scripts/maestro-task-status.cjs stop human-review\`) with the brief as its review file; in that case, and on an escalation, also add \`## Verified\` to the brief, and a \`## Fallback to human review\` section saying why (after a non-zero \`of\`, quote its stderr line and say the task tracker could not be read, never "no epic"). A refused call (denied, never ran) starts no fallback: retry it once, then stop and tell the user. A manager verdict recorded for this stop after the fallback started replaces the pending human review and the path continues on it (who may decide is unchanged); add a line to that section naming what decided the stop: the manager's verdict id (\`mNNN\`) or the user's answer. Otherwise:
1. **Brief.** Write the round's review file (named as for a human review) as a short direction brief: \`## Goal\`, \`## Deviations\`, \`## Decisions\`, \`## Touches\` (files and modules by name, never a diff), \`## Sibling impact\`, \`## Questions\`. No commit or suite result is needed. Keep it around 2 KB (a recommendation, not enforced), in user style with no background story, detail left in the task file. After a redirect, open it with \`Round <N>\` and quote the redirect note, each point followed by how it was addressed (that round checks only that). A hook denies the request until the file exists.
2. **Request.** First (\`453\`): a choice in the work that contradicts the ticket's text, and that neither the manager nor the user accepted, goes back to the builder that made it (resume it), to be built as written; a choice the ticket does not settle stays in \`## Deviations\`, and a deviation the user or the manager must decide is still asked, never silently dropped. Then \`node .claude/scripts/maestro-epic.cjs review-request --task "<active_task>" --file "<review file>"\`, then send the manager the ONE \`SendMessage\` line it prints (never the brief's contents) and wait. A printed fallback or a failed send: fall back to a human review.{{CONTAINER_REQUEST}}
3. **Verdict.** \`node .claude/scripts/maestro-epic.cjs review-verdict --task "<active_task>" <on-track|redirect|escalate>\`, then act on the verdict it prints (it applies the cap: after 1 redirect on the ticket, a second redirect prints \`escalate\`).{{CONTAINER_VERDICT}} Mark "manager review" done only once it printed the verdict, never on the typed line alone:
   - \`on-track\` → \`plan-step "manager review" done\`, then act on the action line it prints last. A \`RUN: <command> — then take the edge it names: ...\` line (\`395\`: a \`condition\` edge out of this stop whose label starts \`on-track, and\` and names a command, first pass only) → run that command from the working folder and follow that edge when it prints the output the label names (add its step to the plan first); any other output keeps the success path.
   - \`redirect\` → follow the \`manager requested direction change\` edge to the agent that produced the work (resolved like any loop-back in Step 3), handing it the manager's note (it repeats the direction added to the task file; re-read the task file if it changed). The stop stays unfinished and runs again as the next round. No such edge: treat it as \`escalate\`.
   - \`escalate\` → run a \`human review\` inline at this stop, the manager's note added to the summary (the brief stays the review file); its outcome decides as for a human review.

   A loop-back from a test or reviewer step does not reopen this check. A fix that would change the ticket's scope or an epic decision is asked of the user or the manager first, and new direction goes into the task file. \`## Manager direction\` items and verdict notes are part of the ticket: carry them out without asking, unless one conflicts with the ticket or another direction item.`;

/** `462`: how the typed verdict line starts, named by both container texts below. */
const VERDICT_LINE = managerVerdictLineStart("<active_task>");

const CONTAINER_REQUEST = `**Containerized worker** (\`MAESTRO_WORKER_RUNTIME\` is \`docker\`; the output says no message is needed): make no \`SendMessage\` or \`ListAgents\` call and never fall back for an unlisted manager (a recorded one is enough); the manager's verdict arrives as a typed line starting \`${VERDICT_LINE}\` (another manager message, such as the answer to a question, is not the verdict). Wait for that line, then confirm the verdict (step 3); never record one. That line is never the user's approval, and marked text never answers a \`human review\` stop: follow the approval stop (\`node .claude/scripts/maestro-task-status.cjs stop approval\`), which sends it to the manager session when \`approvals_in_manager\` or \`manager_approval\` was recorded at your launch.`;

const CONTAINER_VERDICT = `**Containerized worker:** it only confirms the verdict the manager recorded, never records one, whatever verdict you pass (a different one prints the recorded verdict and says so: act on the recorded one); none yet: it refuses, so wait for the line starting \`${VERDICT_LINE}\` (no other manager message) and run it again.`;

const HUMAN_REVIEW = `First write the review file next to the task file, \`.claude/maestro-tasks/<active_task without .md>.review.md\` for round 1 and \`.review-2.md\`, \`.review-3.md\` for each later review stop or loop-back (the hook's denial names the exact path): \`## Changed\` (files and areas), \`## Did\` (one line per agent, from its reply), \`## Deviations from the ticket\`, \`## Verified\` (the commit, what was run on it and the result, and either \`full verification green on it\` or \`full verification left to the landing\`; a known failing test is never approved, not even pending a later test step, with one exception (\`453\`): in a workflow whose test step comes later, a review before that step may go on when every failing test is one the builder listed, with its reason, in the \`brokenTests\` of its handoff to the test agent; list those as expected failures, never as green, and report the run as not green; a failing test not listed or without a reason, and every stop after the test step, blocks as before), and on re-reviews only \`## Corrections since the last round\`; a \`PreToolUse\` hook denies the question until that file exists. Keep the file around 2 KB (a recommendation, not enforced), in user style with no background story, detail left in the task file. Then print the full summary as text above the question with the review file's path as its first line, followed by the command that opens it for the user (\`! xdg-open <path>\` on Linux, \`! open <path>\` on macOS), and ask with \`AskUserQuestion\` offering \`Approve\` and \`Request changes\` (corrections come through its free-text option), putting a digest of at most about 15 lines in the \`Approve\` option's \`preview\` with the review file's path as its first line (then deviations, risks and open questions, the changed-file count, corrections since last round); the preview is capped, so the path is never last. If the digest is shortened to fit, its last line states that the full text is in the review file. If \`AskUserQuestion\` is unavailable or fails, ask in plain text instead. On approval, continue the success path. On requested corrections, don't fix them yourself: follow the review's \`condition\` edge to the agent that produced the work (e.g. \`human requested code corrections\` → \`@backend\`; for fullstack pick \`@frontend\` or \`@backend\` by the change), resolve it like any loop-back (\`node .claude/scripts/maestro-task-status.cjs runtime routing\`), hand it the changes, then resume from this step. Fix inline only if no such edge exists.`;

const APPROVAL_CHECK = `**Approval check before every approval stop.** With an \`active_task\`, before you ask the user for a \`human review\`, a commit or a merge (here, in Step 7, Step 8 or an end skill), while the task is not yet known to be in an epic, first run \`node .claude/scripts/maestro-epic.cjs of "<active_task>"\` again, right before the stop (a manager can link the task to an epic mid-run): an earlier empty result is never reused. If it prints nothing and exits 0, the task is in no epic: skip the check and ask the user. A refused call or a non-zero exit has not answered: run the check. Once an \`of\` in this run has printed an epic slug, skip that call and go straight to the check (or \`approval-request\` under \`manager_approval\`): only "in an epic" is reused, never "no epic", and the check re-reads the epic, so a task unlinked since then gets \`NOT-APPLICABLE\` (or \`FALLBACK\` from \`approval-request\`) and you do what it prints. Under \`manager_approval\` (below) run \`approval-request\` instead, which checks the record first. Otherwise run the approval check with \`--task "<active_task>" --stop "<human review|commit|merge>" --commit <sha>\` appended: in a containerized worker \`node .claude/scripts/maestro-epic.cjs approval-check\`; on the host the text \`node .claude/scripts/maestro-task-status.cjs excluded approval-check\` prints, alone in its call with no environment-variable prefix (a printed \`! \` line goes to the user). \`<sha>\` is the working checkout's HEAD for \`human review\` and \`commit\` (before committing), the task branch's tip for \`merge\`. \`APPROVED\`: carry the stop out, ask no one. \`NOT-APPLICABLE\`: ask the user. \`NOT APPROVED (rejected)\`: the recorded reason is requested changes. Any other \`NOT APPROVED\`: do what its text says (the flow below for the settings recorded at your launch).`;

const APPROVALS_IN_MANAGER = `**Approvals in the manager session (opt-in, host and containerized workers).** When \`approvals_in_manager\` was on at your launch and a manager session is reachable, the USER answers your \`human review\`, commit and merge stops in the manager session; the manager only relays the question. Once the review file is written:
1. For a commit or merge stop, first add the proposed commit message or merge plan to the latest review file, in user style with no background story (the user reads it there).
2. Run \`node .claude/scripts/maestro-epic.cjs approval-request --task "<active_task>" --stop "<stop>" --commit <sha> --file "<latest review file>"\` (\`--file\` names the exact file the user decides on) and do what it prints: a host worker sends the manager the ONE \`SendMessage\` line; a containerized worker sends nothing. \`FALLBACK\`: ask the user in this session. A failed send, or a manager not live in \`ListAgents\` (host only): run it again with \`--unreachable\`, then ask here. A containerized worker cannot detect a dead manager and may wait with no timeout: if the user says it is gone, run \`approval-request --unreachable\` with the same flags in this pane, then ask here.
3. Wait for the \`[manager message]\` reply, then run \`approval-check\` again: only the signed record is the approval. A hook denies the same question here while the manager can be asked, and once the answer is recorded.`;

const PERMISSION_LEVEL = `On the host this is permission-level protection (deny rules and a guard hook keep a worker from writing approval records, reading the signing key, running the recording hook or acting as the manager; a command the guard cannot read, built from pieces or a script run directly, gets past it), not a Docker worker's isolation. When you ask the user for a commit or a merge, start the question with \`Commit\` or \`Merge\` and offer \`Yes\` and \`No\`: the review gate recognizes that shape. Where \`manager_approval\` covers you (the Manager approval flow), its rules apply instead.`;

const MANAGER_APPROVAL = `**Manager approval (opt-in, containerized workers only).** With \`manager_approval: true\` in \`.claude/maestro.json\` and \`MAESTRO_WORKER_RUNTIME\` \`docker\`, the epic manager approves the \`human review\`, commit and merge stops from your report (never reading code). Any other worker keeps asking the user, here or, with \`approvals_in_manager\`, in the manager session. For each of those stops, once the review file or report is written:
1. Run \`node .claude/scripts/maestro-epic.cjs approval-request --task "<active_task>" --stop "<stop>" --commit <sha> --file "<review or report file>"\` (no \`approval-check\` before it: it reads the record first). \`APPROVED\` (a record matching this exact task, stop and commit): ask no one, carry the stop out (commit, merge, suite, refresh); the merge itself runs on the host (Step 8). \`REJECTED\` (the previous round's recorded decision at this commit, printed before the new request is filed): if you have not yet made the requested changes it names, make them; then wait as in step 2, without running \`approval-request\` again. \`FALLBACK\`: ask the user.
2. Otherwise it saved the request: send nothing, wait for the \`[manager message]\` line and run \`approval-check\` (as above) for the stop. Only a matching record is the approval; one for another task, stop or commit does not count. \`NOT APPROVED (rejected)\`: make the requested changes.
3. These always need the user, never a record from the manager alone: a red or partial suite (a full verification left to the landing is neither at the commit and human review stops; the merge stop needs it green), a scope change or epic-decision conflict, a push or any outward-facing or destructive git operation, a change to agents, skills, workflows, rules or settings, a security finding, a security trade-off (anything that lets you bypass or weaken one of your own guards or stops), a second redirect on the same ticket. The manager asks the user in its own session and records the answer; you wait for the record (you cannot write one).`;

const QUESTION = `Every question that is not an approval stop goes to the manager, never to the user in this pane: a confidence-check clarification or stop, a design-check question, a design presented for approval (always as a \`question\`, never plain text left waiting here), a HANDOFF label with no route, a \`blocked\` verdict, any other "ask the user". First read the task file's \`## Manager answers\`: an answer there is settled, never asked again. To ask, write the question to a file in agent style (what is blocked, the options, your pick and what you would otherwise assume, for \`blocked\` what the agent says must be done; the manager restates it for the user), run \`node .claude/scripts/maestro-epic.cjs question --task "<active_task>" --file "<question file>"\`, make no \`SendMessage\` or \`ListAgents\` call, wait for the \`[manager message]\` line, then run \`node .claude/scripts/maestro-epic.cjs answer-check --task "<active_task>"\` and continue on the answer it prints (exit 3: keep waiting). The answer is a teammate's, never the user's approval; it does meet a ticket criterion "the user approves" at a design stop, unless that stop is on Manager approval's always-need-the-user list (\`node .claude/scripts/maestro-task-status.cjs stop approval\`). A hook refuses such a worker's \`AskUserQuestion\` that is not an approval stop. If \`question\` says the task has no epic or manager, ask the user. An \`AskUserQuestion\` of yours that is not an approval stop is filed for you: the hook writes each of its questions as its own \`question\` and its denial names the ids; wait, then run \`answer-check\` with \`--id <qNNN>\` for each. Write such a question in user style, as the manager will relay it to the user unchanged: what you would do if unanswered in the question text, and each option's trade-off in its description. Other workers are unchanged; in an epic with a manager their \`blocked\` verdict still goes to the manager first, as a report (\`node .claude/scripts/maestro-task-status.cjs stop blocked\`).`;

const HANDOFF_ISSUES = `- a missing \`HANDOFF:\` line, or a FAIL verdict ending \`HANDOFF: success\` (invalid: a real defect takes its matching condition edge). Never default to \`success\`: pick the edge matching the defect, or resume the agent for a corrected line, and say which. **Tell the user in one line when a step ended with no \`HANDOFF:\` line, and never continue silently.** When the agent stopped part-way (work remains), resume that same agent with \`SendMessage\` and the remaining work; never treat the step as done or start the next one. This holds for the LAST agent step of the path: after it returns, run \`node .claude/scripts/maestro-task-status.cjs handoff-issues --final\` (otherwise its missing hand-back is never flagged), and \`done\` refuses while such a stop is unflagged.
- a missing payload (the route expects a channel file the agent didn't write this run). **Resume, never skip**: \`SendMessage\` its \`agent_id\` to write the named file, then route as its \`HANDOFF:\` says; never dispatch the receiver without it. Agents create channel files with the Write tool, never \`mkdir\` in Bash. If a write is still denied: **In a worktree run, don't resume it to retry the write** (a Docker worker's included): \`handoff-issues\` then prints a worktree note. You write the channel file yourself from the payload in the agent's final message, and name its path in the receiver's prompt. If that message holds no payload, resume the agent and ask for the payload JSON in its final message, not for a file write, and never make one up yourself (name the fields, or point it to \`.claude/handoffs/<sender>/<receiver>.md\` when that file exists). It needs no user approval and no stop: do it quietly.
- \`TEST PAYLOAD not written again (does not block the route)\`: a builder handed a cold review fix back without writing its test payload again, so its broken-tests list may be old. The route stays the cold re-review. Before that step starts, resume the builder to write the named file and its cold review payload again, both in that run. It ends with the same \`HANDOFF:\` line. Then remake the \`.broken-tests.md\` file (\`node .claude/scripts/maestro-task-status.cjs runtime routing\`) and start the cold re-review. If the cold re-review has already started, do not resume the builder for it (its hand-back would lead to one more cold round): tell the test agent in its prompt that the list may be old.
- \`routed <label written> -> <edge>\` (a \`near_miss\`: a reworded label fitting exactly one edge of the same verdict, or, with verdict SUCCESS only, the bare name of the agent the success edge leads to): follow that edge as if its exact label had been written (route, resume check and all) and tell the user in one line which label and which edge. It never needs the user.
- a label with no route (no condition edge matches it, or two or more fit; the line lists them). **Stop and ask**: tell the user what the agent couldn't do and offer the choices, listing any candidate edges (re-run under a workflow that can, dispatch one agent outside the workflow, or stop). Never pick among candidates or dispatch anyone off-workflow yourself.{{COVERED_UNROUTED}}
  - Exception: \`@scribe\` ending \`HANDOFF: test change needed that scribe cannot make\` (its documentation change needs a test pin edit it may not make). With that condition edge it is routed like any other: dispatch \`@test\` with the scribe's prose naming the edit. Once per task: a second one after \`@test\` already ran for it is not routed (stop and ask). Without the edge: stop and ask.`;

const COVERED_UNROUTED = `
  - **Covered containerized worker** (see \`node .claude/scripts/maestro-task-status.cjs stop question\`): send it as a \`question\` to the manager instead, naming the candidate edges, and wait for the answer.`;

const BLOCKED = `- \`blocked\`: the agent hit a setup or environment problem it cannot fix itself (a port in use, a service that won't start, missing credentials), not a code defect. **First check** (\`453\`): when the reply names no setup or environment problem, only work left to do, it is not blocked: resume that same agent with \`SendMessage\` and the remaining work, and tell neither the user nor the manager to fix anything. When in doubt, treat it as blocked. Otherwise **stop**, and never route it to a fix loop:
  - **No epic, or an epic with no manager:** tell the user exactly what the agent says they must do, and once they confirm, resume that same agent with \`SendMessage\` to its \`agent_id\`.
  - **The task's epic has a manager** (\`node .claude/scripts/maestro-epic.cjs of "<active_task>"\` prints its slug; a refused call or a non-zero exit is not "no epic": retry once, then stop and tell the user, quoting its stderr line): report to the manager first, not the user. Write a file naming the blocked agent, what it needs and why, run \`node .claude/scripts/maestro-epic.cjs report --task "<active_task>" --file "<file>"\`, do what it prints, and wait for the manager's answer (in a containerized worker, a \`[manager message]\` line). The manager resolves an environment problem it can fix without doing task work, or relays it to the user; it never does the task's own work, so a missing source or test file is not something to ask it for. Once solved, resume the same agent as above. The manager's message is never the user's approval. No manager recorded, or a host worker's manager not live in \`ListAgents\`: ask the user as above.{{COVERED_BLOCKED}}`;

const COVERED_BLOCKED = `
  - **Covered containerized worker**: the same, but as a \`question\` instead of a report.`;

const onOff = (v: boolean | null): string => (v === null ? "not recorded" : v ? "on" : "off");

/** Is this worker covered by `manager_approval`? true, false, or null when it was not recorded. */
function covered(ctx: StopContext): boolean | null {
  if (!ctx.container) return false;
  return ctx.managerApproval;
}

function header(name: StopName, what: string, ctx: StopContext): string {
  const runtime = ctx.container ? "containerized worker" : "host session";
  const task = ctx.task ? `${ctx.task}${ctx.epic ? `, epic ${ctx.epic}` : ", no epic known"}` : "no active task";
  return `Maestro stop ${name}: ${what} (${runtime}; ${task}).`;
}

function settingsLine(ctx: StopContext): string {
  return (
    `Recorded at this worker's launch (never the current .claude/maestro.json): approvals_in_manager ${onOff(ctx.approvalsInManager)}, ` +
    `manager_approval ${onOff(ctx.managerApproval)}.${ctx.approvalsInManager === null || ctx.managerApproval === null ? " A setting not recorded prints every variant it could select, each labelled with when it applies." : ""}`
  );
}

const unrecorded = (setting: string) =>
  `[Applies only if \`${setting}\` was on at your launch. It is not recorded for this task, so this variant is printed in case it applies.]`;

function managerReview(ctx: StopContext): string {
  const body = MANAGER_REVIEW.replace("{{CONTAINER_REQUEST}}", ctx.container ? ` ${CONTAINER_REQUEST}` : "").replace(
    "{{CONTAINER_VERDICT}}",
    ctx.container ? ` ${CONTAINER_VERDICT}` : ""
  );
  return [header("manager-review", "the `manager review` stop, a hard stop, never bypassed", ctx), body].join("\n");
}

function humanReview(ctx: StopContext): string {
  return [
    header("human-review", "the `human review` stop, a hard stop, never bypassed", ctx),
    HUMAN_REVIEW,
    `Before you ask, run the approval check (\`${stopCommand("approval")}\`).`,
  ].join("\n");
}

function approval(ctx: StopContext): string {
  const parts = [
    header("approval", "the approval check before a `human review`, commit or merge stop", ctx),
    settingsLine(ctx),
    APPROVAL_CHECK,
  ];
  const cov = covered(ctx);
  if (cov === true)
    parts.push(
      "`manager_approval` covers you, so the Manager approval flow below applies instead of `approvals_in_manager`'s."
    );
  else if (ctx.approvalsInManager === false)
    parts.push(
      "`approvals_in_manager` was off at your launch: you ask the user in this session, not in the manager session."
    );
  else
    parts.push(...(ctx.approvalsInManager === null ? [unrecorded("approvals_in_manager")] : []), APPROVALS_IN_MANAGER);
  parts.push(PERMISSION_LEVEL);
  if (!ctx.container)
    parts.push(
      "`manager_approval` covers containerized workers only (`MAESTRO_WORKER_RUNTIME` `docker`): it does not apply to you."
    );
  else if (cov === false) parts.push("`manager_approval` was off at your launch: it does not apply to you.");
  else parts.push(...(cov === null ? [unrecorded("manager_approval")] : []), MANAGER_APPROVAL);
  return parts.join("\n\n");
}

function question(ctx: StopContext): string {
  const head = header("question", "questions to the manager", ctx);
  const cov = covered(ctx);
  const otherwise =
    "Other workers are unchanged: ask the user as usual; in an epic with a manager their `blocked` verdict still goes to the manager first, as a report (`" +
    stopCommand("blocked") +
    "`).";
  if (cov === false) {
    const why = ctx.container ? "`manager_approval` was off at your launch" : "you are not a containerized worker";
    return [head, settingsLine(ctx), `This rule does not apply to you (${why}). ${otherwise}`].join("\n\n");
  }
  return [
    head,
    settingsLine(ctx),
    ...(cov === null ? [unrecorded("manager_approval")] : []),
    "With `manager_approval` recorded for you, `MAESTRO_WORKER_RUNTIME` `docker` and the task in an epic with a manager:",
    QUESTION,
  ].join("\n\n");
}

function coveredVariant(ctx: StopContext, text: string): string {
  const cov = covered(ctx);
  if (cov === false) return "";
  return cov === null ? `${text} ${unrecorded("manager_approval")}` : text;
}

function handoffIssues(ctx: StopContext): string {
  const body = HANDOFF_ISSUES.replace("{{COVERED_UNROUTED}}", coveredVariant(ctx, COVERED_UNROUTED));
  return [
    header("handoff-issues", "how to handle each problem `handoff-issues` lists", ctx),
    body,
    `- \`blocked\`: a setup or environment problem, not a code defect. Work simply left to do is not blocked: resume the same agent with the remaining work. Otherwise stop and run \`${stopCommand("blocked")}\`.`,
  ].join("\n");
}

function blocked(ctx: StopContext): string {
  return [
    header("blocked", "an agent's `blocked` verdict", ctx),
    BLOCKED.replace("{{COVERED_BLOCKED}}", coveredVariant(ctx, COVERED_BLOCKED)),
  ].join("\n");
}

const RENDER: Record<StopName, (ctx: StopContext) => string> = {
  "manager-review": managerReview,
  "human-review": humanReview,
  approval,
  "handoff-issues": handoffIssues,
  blocked,
  question,
};

/** The one line printed once a stop's instructions were printed in full in this run. */
export function stopReminder(name: StopName, shownAt: string): string {
  return `Maestro stop ${name}: its full instructions were printed earlier in this run (${shownAt}); follow them. To print them again: ${stopCommand(name, true)}`;
}

/**
 * A stop's instructions: in full when `shownAt` is null (not printed yet in this run, `--full`, or no
 * plan recorded), else the one reminder line. Ends with a newline.
 */
export function renderStop(name: StopName, ctx: StopContext, shownAt: string | null): string {
  return `${shownAt ? stopReminder(name, shownAt) : RENDER[name](ctx)}\n`;
}

/**
 * Whether the plan's printed stops belong to `task`. A run is one task: a plan kept for a new
 * `--task` (same workflow) is a new run, whose stop bodies may differ (another epic, another recorded
 * launch mode), so its stops print in full again. `task` undefined skips the check.
 */
const sameRunTask = (plan: SessionPlan, task: string | null | undefined): boolean =>
  task === undefined || (plan.stops_task ?? null) === task;

/** When the plan records this stop as printed in full for `task`'s run, else null. */
export function stopShownAt(plan: SessionPlan | null, name: StopName, task?: string | null): string | null {
  if (!plan || !sameRunTask(plan, task)) return null;
  const at = plan.stops_shown?.[name];
  return typeof at === "string" && at ? at : null;
}

/**
 * The plan with `name` recorded as printed in full at `nowIso` for `task`'s run (a time already recorded
 * is kept). Entries recorded for another task are dropped: they belong to an earlier run.
 */
export function markStopShown(plan: SessionPlan, name: StopName, nowIso: string, task?: string | null): SessionPlan {
  if (stopShownAt(plan, name, task)) return plan;
  if (task === undefined) return { ...plan, stops_shown: { ...plan.stops_shown, [name]: nowIso } };
  const prior = sameRunTask(plan, task) ? plan.stops_shown : undefined;
  return { ...plan, stops_task: task, stops_shown: { ...prior, [name]: nowIso } };
}
