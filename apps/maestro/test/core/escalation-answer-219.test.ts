// `219`: the user's answer to a manager's approval escalation is recorded from the manager session, and
// the worker's approval-check accepts it for that exact task, stop and commit. Runs the plugin's real
// review-gate hook (PostToolUse) and epic CLI against a real git checkout, with payloads from the
// captured-shape fixtures. The project's maestro.json carries no approval flag: the record does not
// depend on the config (the recording gate was removed; the escalation command is the guard).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { addWorker } from "../../src/core/epics.js";
import {
  parseEscalationAnswer,
  projectKeyFor,
  readApproval,
  readPendingEscalation,
} from "../../src/core/manager-approval.js";
import {
  FIXTURE_NAMES,
  REJECT_REASON,
  TASK,
  EPIC,
  WORKER_SID,
  captured,
  cli,
  escalate,
  git,
  hookOut,
  makeProject,
  removeProject,
  runPost,
  setWorkerRoute,
  type Ctx,
} from "../helpers/escalation-219.js";

const QUESTION = `[approval-escalation:${TASK}:commit] Approve the "commit" stop of ${TASK} at commit X?`;
const key = (ctx: Ctx) => ({ project: projectKeyFor(ctx.root), epic: EPIC, task: TASK, stop: "commit" as const });

let ctx: Ctx;

beforeEach(() => {
  ctx = makeProject("maestro-219-answer-");
  // The worker was launched on a host with approvals_in_manager on: its route is ask-manager.
  addWorker(ctx.root, EPIC, "w-219", TASK, undefined, {
    runtime: "host",
    manager_approval: false,
    approvals_in_manager: true,
  });
});
afterEach(() => removeProject(ctx));

describe("the captured answer shapes are read (219)", () => {
  it.each(FIXTURE_NAMES)("%s: Approve reads as approved", (name) => {
    const p = captured(ctx, name, QUESTION, "Approve");
    expect(parseEscalationAnswer(p.tool_input, p.tool_response)).toMatchObject({
      task: TASK,
      stop: "commit",
      decision: "approved",
      answer: "Approve",
    });
  });

  it.each(FIXTURE_NAMES)("%s: Reject with a reason reads as rejected, keeping the reason", (name) => {
    const p = captured(ctx, name, QUESTION, `Reject: ${REJECT_REASON}`);
    const parsed = parseEscalationAnswer(p.tool_input, p.tool_response);
    expect(parsed?.decision).toBe("rejected");
    expect(parsed?.answer).toContain(REJECT_REASON);
  });

  it.each(FIXTURE_NAMES)("%s: an answer that does not start with the option label is no decision", (name) => {
    const p = captured(ctx, name, QUESTION, "do not approve");
    expect(parseEscalationAnswer(p.tool_input, p.tool_response)?.decision).toBeNull();
  });

  it("a multi-select answer naming both labels is no decision", () => {
    const p = captured(ctx, "multi-select.json", QUESTION, "Approve");
    (p.tool_response as { answers: Record<string, unknown> }).answers = { [QUESTION]: ["Approve", "Reject"] };
    expect(parseEscalationAnswer(p.tool_input, p.tool_response)?.decision).toBeNull();
  });

  it("an unknown response shape is no decision, and the answer carries its JSON", () => {
    const p = captured(ctx, "unknown-shape.json", QUESTION, "Approve");
    const parsed = parseEscalationAnswer(p.tool_input, p.tool_response);
    expect(parsed?.decision).toBeNull();
    expect(parsed?.answer).toContain("submitted");
  });
});

describe("an answer given in the manager session is recorded and the worker's check accepts it (219)", () => {
  it.each(FIXTURE_NAMES)("%s: Approve writes the signed user record and approval-check passes", (name) => {
    const question = escalate(ctx, "commit");
    const r = runPost(ctx, captured(ctx, name, question, "Approve"));
    expect(r.status).toBe(0);
    const out = hookOut(r.stdout);
    expect(out?.systemMessage).toBeUndefined();
    expect(out?.hookSpecificOutput?.additionalContext).toContain("Recorded");
    expect(out?.hookSpecificOutput?.additionalContext).toContain("approval-check");

    expect(readApproval(ctx.approvals, key(ctx))).toMatchObject({
      source: "user",
      decision: "approved",
      stop: "commit",
      commit: ctx.commit,
      answer: "Approve",
    });
    expect(typeof readApproval(ctx.approvals, key(ctx))?.signature).toBe("string");
    expect(readPendingEscalation(ctx.approvals, key(ctx))).toBeNull();

    const check = cli(ctx, ["approval-check", "--task", TASK, "--stop", "commit", "--commit", ctx.commit]);
    expect(check.status).toBe(0);
    expect(check.stdout).toMatch(/^APPROVED/);
  });

  it.each(FIXTURE_NAMES)("%s: Reject writes the rejection and approval-check reports it with the reason", (name) => {
    const question = escalate(ctx, "commit");
    const r = runPost(ctx, captured(ctx, name, question, `Reject: ${REJECT_REASON}`));
    expect(r.status).toBe(0);
    expect(hookOut(r.stdout)?.systemMessage).toBeUndefined();
    expect(hookOut(r.stdout)?.hookSpecificOutput?.additionalContext).toContain("Recorded");

    expect(readApproval(ctx.approvals, key(ctx))).toMatchObject({ source: "user", decision: "rejected" });
    const check = cli(ctx, ["approval-check", "--task", TASK, "--stop", "commit", "--commit", ctx.commit]);
    expect(check.status).toBe(2);
    expect(check.stdout).toMatch(/^NOT APPROVED \(rejected\)/);
    expect(check.stdout).toContain(REJECT_REASON);
  });

  it("a record for the escalated commit does not settle a different commit", () => {
    const question = escalate(ctx, "commit");
    runPost(ctx, captured(ctx, "answers-map.json", question, "Approve"));
    git(ctx, "commit", "--allow-empty", "-q", "-m", "a later commit");
    const later = git(ctx, "rev-parse", "HEAD");
    expect(later).not.toBe(ctx.commit);
    const other = cli(ctx, ["approval-check", "--task", TASK, "--stop", "commit", "--commit", later]);
    expect({ status: other.status, out: other.stdout }).toEqual({
      status: 2,
      out: expect.stringMatching(/^NOT APPROVED/),
    });
  });

  it("a worker session answering the same marked question records nothing", () => {
    const question = escalate(ctx, "commit");
    const r = runPost(ctx, captured(ctx, "answers-map.json", question, "Approve", WORKER_SID));
    expect(hookOut(r.stdout)?.systemMessage).toMatch(/NOT recorded/);
    expect(readApproval(ctx.approvals, key(ctx))).toBeNull();
    expect(readPendingEscalation(ctx.approvals, key(ctx))).not.toBeNull();
  });
});

describe("a Reject is recorded on every route that escalates, and its reason survives in full (219)", () => {
  it("ask-here: the manager is not asked, so approval-escalate refuses the stop", () => {
    setWorkerRoute(ctx, "ask-here");
    const r = cli(ctx, [
      "approval-escalate",
      "--task",
      TASK,
      "--stop",
      "commit",
      "--commit",
      ctx.commit,
      "--reason",
      "user-approval",
    ]);
    expect(r.status).not.toBe(0);
    expect(r.stderr + r.stdout).toMatch(/manager_approval is not enabled/);
  });

  it.each(["ask-manager", "manager-judges"] as const)(
    "%s: the Reject is recorded, the hook says so, and approval-check from the worker runtime reports the rejection with its reason",
    (route) => {
      const runtime = setWorkerRoute(ctx, route);
      // The manager escalates on the host; only the worker's approval-check runs in its container.
      const question = escalate(ctx, "commit");
      const r = runPost(ctx, captured(ctx, "answers-map.json", question, `Reject: ${REJECT_REASON}`));
      expect(r.status).toBe(0);
      expect(hookOut(r.stdout)?.systemMessage).toBeUndefined();
      expect(hookOut(r.stdout)?.hookSpecificOutput?.additionalContext).toContain("Recorded");

      expect(readApproval(ctx.approvals, key(ctx))).toMatchObject({ source: "user", decision: "rejected" });
      const check = cli(ctx, ["approval-check", "--task", TASK, "--stop", "commit", "--commit", ctx.commit], runtime);
      expect(check.status).toBe(2);
      expect(check.stdout).toMatch(/^NOT APPROVED \(rejected\)/);
      expect(check.stdout).toContain(REJECT_REASON);
    }
  );

  it("a multi-line Reject reason is kept whole in the record and in approval-check's output", () => {
    const first = "the tests do not cover the new branch";
    const second = "and the second line names the commit to fix";
    const question = escalate(ctx, "commit");
    const r = runPost(ctx, captured(ctx, "answers-map.json", question, `Reject: ${first}\n${second}`));
    expect(r.status).toBe(0);
    expect(hookOut(r.stdout)?.systemMessage).toBeUndefined();
    expect(hookOut(r.stdout)?.hookSpecificOutput?.additionalContext).toContain("Recorded");

    const record = readApproval(ctx.approvals, key(ctx));
    expect(record).toMatchObject({ source: "user", decision: "rejected" });
    expect(record?.answer).toContain(first);
    expect(record?.answer).toContain(second);
    const check = cli(ctx, ["approval-check", "--task", TASK, "--stop", "commit", "--commit", ctx.commit]);
    expect(check.status).toBe(2);
    expect(check.stdout).toMatch(/^NOT APPROVED \(rejected\)/);
    expect(check.stdout).toContain(first);
    expect(check.stdout).toContain(second);
  });
});
