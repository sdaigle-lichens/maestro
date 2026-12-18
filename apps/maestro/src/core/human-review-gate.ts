// The review summary gate (`130`, extended to manager review by `132`).
//
// At a `human review` step the orchestrator must show the user what changed. Prose alone was
// skipped or hidden behind the question dialog, so the summary is made structural: each round the
// orchestrator writes a review file next to the task file, and a PreToolUse hook
// (`plugins/maestro/scripts/maestro-human-review-gate.js`) refuses AskUserQuestion while the
// session's current step is a review stop and that round's file does not exist.
//
// `132`: a `manager review` stop is gated the same way. There the review file is the direction brief
// the epic's manager reads, so the hook also refuses a SendMessage addressed to that manager (the
// review request) until the file exists, and AskUserQuestion too (the escalation and fallback cases
// ask the user inline at the same stop).
//
// "Current step" is the first unfinished step of the plan recorded in the session's session.json
// (`maestro-task-status.cjs plan` / `plan-step`).
//
// `190`: the gate fails closed. A session whose state records none of `workflow`, `active_task` or
// `plan` is not in a Maestro run and is never gated, nor is a plan whose current step is not a review
// stop. A run where the gate cannot tell whether a stop applies (no plan recorded, a plan with no
// step list, a review stop with no active task, an unknown epic manager) ASKS the user.
//
// Imports nothing: the file-existence probe and the manager's name are passed in, so this rides the
// `maestro-session` bundle (which must stay free of `node:sqlite`) without touching its generated
// import names.

export const HUMAN_REVIEW_LABEL = "human review";
export const MANAGER_REVIEW_LABEL = "manager review";

/** `<task>.review.md` for round 1, `<task>.review-<n>.md` from round 2. */
export const REVIEW_FILE_PATTERN = /\.review(-\d+)?\.md$/;

/**
 * `143`: where the review file's path goes in an approval summary. The Approve preview is capped, so
 * the path is the FIRST line of both the digest and the printed summary, never the last. The
 * orchestrator template (`templates/maestro/SKILL.md`) carries the same words.
 */
export const SUMMARY_PLACEMENT = (file: string): string =>
  `print the full summary as text above the question with the review file's path (${file}) as its first line, ` +
  "and ask with AskUserQuestion, putting a digest of at most 15 lines in the Approve option's preview with the " +
  "review file's path as its first line (then deviations, risks and open questions, changed-file count, " +
  "corrections since last round). If the digest is shortened to fit, its last line states that the full text " +
  "is in the review file.";

export interface PlanStepLike {
  label?: unknown;
  status?: unknown;
}

export interface PlanLike {
  steps?: unknown;
  /** Loop-backs recorded by `plan-step <label> pending`; each one starts a new review round. */
  loopbacks?: unknown;
  /** A forward condition edge's target step (`348`), run once every review stop before it is finished. */
  route_target?: unknown;
}

/** `ask: true` hands the call to the user (`190`); without it a refusal is a deny. */
export type HumanReviewVerdict = { allow: true } | { allow: false; reason: string; ask?: true };

/** The session.json fields the gate reads. */
export interface ReviewGateState {
  workflow?: unknown;
  active_task?: unknown;
  plan?: PlanLike | null;
}

/** `190`: has this session started a Maestro run? A session name alone does not count. */
export function isInMaestroRun(state: ReviewGateState | null | undefined): boolean {
  return !!state && [state.workflow, state.active_task, state.plan].some((v) => v !== undefined && v !== null);
}

/** The reason shown when the gate asks because it cannot tell whether a review stop applies. */
export function cannotTellReason(why: string): string {
  return (
    `Maestro review gate: cannot tell whether a review stop applies (${why}). ` +
    "Approve only if this does not skip a human or manager review. The workflow records its path with " +
    "`node .claude/scripts/maestro-task-status.cjs plan` and `plan-step`."
  );
}

const cannotTell = (why: string): HumanReviewVerdict => ({ allow: false, ask: true, reason: cannotTellReason(why) });

export type ReviewStopLabel = typeof HUMAN_REVIEW_LABEL | typeof MANAGER_REVIEW_LABEL;

function isReviewStop(label: unknown): label is ReviewStopLabel {
  return label === HUMAN_REVIEW_LABEL || label === MANAGER_REVIEW_LABEL;
}

/** Is this a review file rather than a task file? Task listings must skip these. */
export function isReviewFile(filename: string): boolean {
  return REVIEW_FILE_PATTERN.test(filename);
}

/** The review file name for a task file and a 1-based round. */
export function reviewFileName(taskFile: string, round: number): string {
  const base = taskFile.replace(/^.*[\\/]/, "").replace(/\.md$/, "");
  return round <= 1 ? `${base}.review.md` : `${base}.review-${round}.md`;
}

/**
 * The review stop the session is at and its round, or null when its current step is not a review
 * stop. Round = 1 + loop-backs recorded + review stops (human or manager) already passed, so a
 * second review stop in one plan and a re-review after corrections each get their own file.
 */
export function currentReviewStop(plan: PlanLike | null | undefined): { label: ReviewStopLabel; round: number } | null {
  if (!plan || !Array.isArray(plan.steps)) return null;
  const steps = plan.steps as PlanStepLike[];
  // `348`: a `skipped` step is finished too, so a skipped step before a review stop keeps the stop current.
  const open = (s: PlanStepLike | undefined) => !!s && s.status !== "done" && s.status !== "skipped";
  let next = steps.findIndex(open);
  if (next === -1) return null;
  // `357`: a forward edge (`route_target`) never passes over an unfinished review stop; the first one
  // between the first unfinished step and the target is the current stop (plan.ts `nextStepIndex`).
  const t = plan.route_target;
  if (typeof t === "number" && Number.isInteger(t) && t > next && t < steps.length && open(steps[t])) {
    for (let i = next; i < t; i++) {
      if (open(steps[i]) && isReviewStop(steps[i].label)) {
        next = i;
        break;
      }
    }
  }
  const label = steps[next].label;
  if (!isReviewStop(label)) return null;
  const doneReviews = steps.filter((s) => s && isReviewStop(s.label) && s.status === "done").length;
  const loopbacks = typeof plan.loopbacks === "number" && plan.loopbacks > 0 ? Math.floor(plan.loopbacks) : 0;
  return { label, round: 1 + loopbacks + doneReviews };
}

/** The round of the review stop the session is at (human or manager), or null when it is at none. */
export function currentReviewRound(plan: PlanLike | null | undefined): number | null {
  return currentReviewStop(plan)?.round ?? null;
}

/**
 * `181`: does manager approval cover this worker's stops? It applies to a containerized worker only,
 * and the answer is the value RECORDED for that worker when it was launched. Only a worker with no
 * record (one launched before settings were recorded, or no epic) falls back to the live
 * `maestro.json` value, which is what the gate read before. So turning `manager_approval` on or off
 * afterwards changes only workers launched afterwards.
 */
export function gateManagerApproval(input: {
  containerWorker: boolean;
  /** The worker's recorded `manager_approval`, or null/undefined when none was recorded. */
  recorded?: boolean | null;
  /** The live `resolveManagerApproval(maestro.json)`. */
  live: boolean;
}): boolean {
  if (!input.containerWorker) return false;
  return typeof input.recorded === "boolean" ? input.recorded : input.live;
}

/** `worker [3fa9c1]` → `worker`: SendMessage may address a session by name plus its listing ref. */
function bareRecipient(to: unknown): string {
  return typeof to === "string" ? to.replace(/\s*\[[^\]]*\]\s*$/, "").trim() : "";
}

const HUMAN_SECTIONS =
  "'## Changed' (files and areas), '## Did' (one line per agent), '## Deviations from the ticket' and, " +
  "on a re-review, '## Corrections since the last round'";

/**
 * `196`: said wherever the fallback to a human review is described. A manager verdict recorded for the
 * same stop after the fallback started replaces the pending human review; the brief then says which
 * one decided the stop. Who may decide is unchanged.
 */
export const LATE_VERDICT_NOTE =
  "A manager verdict recorded for this stop after the fallback started replaces the pending human review: " +
  "the success path continues on it. Say in the brief's '## Fallback to human review' section which one " +
  "decided the stop, the manager's verdict id or the user's answer.";

const BRIEF_SECTIONS =
  "'## Goal', '## Deviations', '## Decisions', '## Touches' (files and modules by name, never a diff), " +
  "'## Sibling impact' and '## Questions'";

/**
 * Judge one tool call. `state` is the session's parsed session.json; `tasksDir` the project's
 * `.claude/maestro-tasks`; `exists` probes a file. AskUserQuestion is in scope at either review
 * stop; SendMessage only at a manager review, and only when it is addressed to `managerName` (the
 * active task's epic manager, resolved by the caller; null or absent leaves SendMessage ungated,
 * unless `managerUnknown` says the caller could not find out).
 */
export function checkHumanReview(input: {
  tasksDir: string;
  /** `190`: further tasks directories (main checkout, task worktree) that may hold the review file. */
  otherTasksDirs?: readonly string[];
  toolName: string | null | undefined;
  toolInput?: { to?: unknown } | null;
  managerName?: string | null;
  /** `190`: the epic manager could not be resolved, which is not the same as there being none. */
  managerUnknown?: boolean;
  state: ReviewGateState | null | undefined;
  exists: (file: string) => boolean;
  /**
   * `177`: set by the hook for a containerized worker whose project turned `manager_approval` on.
   * A human review then never asks the user in this pane: the stop is approved by a matching
   * record in the approvals directory (`message` says which case, built by `approvalGuidance`),
   * so AskUserQuestion is refused either way, with `message` as the reason.
   */
  managerApproval?: { active: boolean; message: string } | null;
  /**
   * `194`: set when the stop is not this pane's to ask: the user answers it in the manager session,
   * or already answered it. Applies to the inline human review of a manager review stop too.
   */
  userApproval?: { message: string } | null;
  /** `194`: the same for a commit or merge approval prompt, which no plan step marks. */
  promptApproval?: { stop: "commit" | "merge"; message: string } | null;
  /** `194`: the epic manager asking the user an escalated stop: never the manager's own review. */
  managerEscalation?: boolean;
}): HumanReviewVerdict {
  if (input.toolName !== "AskUserQuestion" && input.toolName !== "SendMessage") return { allow: true };
  const state = input.state;
  if (!state || !isInMaestroRun(state)) return { allow: true };
  if (input.toolName === "AskUserQuestion") {
    if (input.managerEscalation) return { allow: true };
    // A review stop the plan is at takes precedence over what the question's words look like.
    if (input.promptApproval && !currentReviewStop(state.plan))
      return {
        allow: false,
        reason: `The ${input.promptApproval.stop} approval is not asked here. ${input.promptApproval.message}`,
      };
  }
  const manager = typeof input.managerName === "string" ? input.managerName.trim() : "";
  const toManager = !!manager && bareRecipient(input.toolInput?.to) === manager;
  const sending = input.toolName === "SendMessage";
  if (state.plan === undefined || state.plan === null) {
    // Without a plan, only a message to the manager (or to who may be the manager) can skip a stop.
    if (sending && !toManager && !input.managerUnknown) return { allow: true };
    return cannotTell("the session is in a run but has recorded no plan");
  }
  if (!Array.isArray(state.plan.steps)) return cannotTell("the recorded plan has no list of steps");
  const stop = currentReviewStop(state.plan);
  if (stop === null) return { allow: true };
  if (sending) {
    if (stop.label !== MANAGER_REVIEW_LABEL) return { allow: true };
    if (!toManager && !input.managerUnknown) return { allow: true };
  }
  if (typeof state.active_task !== "string" || !state.active_task)
    return cannotTell(`the session is at a ${stop.label} but has no active task`);

  const { round } = stop;
  const name = reviewFileName(state.active_task, round);
  const inDir = (dir: string) => `${dir.replace(/[\\/]+$/, "")}/${name}`;
  const file = inDir(input.tasksDir);
  const reviewFileExists = [input.tasksDir, ...(input.otherTasksDirs ?? [])].some((d) => input.exists(inDir(d)));
  if (
    reviewFileExists &&
    input.toolName === "AskUserQuestion" &&
    stop.label === HUMAN_REVIEW_LABEL &&
    input.managerApproval?.active
  )
    return {
      allow: false,
      reason: `Human review round ${stop.round}: manager approval is on. ${input.managerApproval.message}`,
    };
  if (reviewFileExists && input.toolName === "AskUserQuestion" && input.userApproval)
    return { allow: false, reason: `Human review round ${round}: ${input.userApproval.message}` };
  if (reviewFileExists) return { allow: true };
  if (sending && !toManager)
    return cannotTell(`the epic manager is unknown and ${name} does not exist, so this may be the review request`);

  if (stop.label === MANAGER_REVIEW_LABEL) {
    return {
      allow: false,
      reason:
        `Manager review round ${round}: the review file is missing. Write ${file} first, as the direction brief ` +
        `with the sections ${BRIEF_SECTIONS}. Then record it with \`node .claude/scripts/maestro-epic.cjs ` +
        `review-request --task "${state.active_task}" --file "${file}"\` and send the manager the one line it ` +
        "prints. On an escalation, or the fallback to human review (no epic, no live manager), the same file is " +
        `the summary: ${SUMMARY_PLACEMENT(file)} ${LATE_VERDICT_NOTE}`,
    };
  }
  return {
    allow: false,
    reason:
      `Human review round ${round}: the review file is missing. Write ${file} first, with the sections ` +
      `${HUMAN_SECTIONS}. Then ${SUMMARY_PLACEMENT(file)}`,
  };
}
