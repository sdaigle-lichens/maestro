// `219`: the worker's fallback when the manager cannot be reached. A containerized worker whose
// approvals go to the manager asks the user in its own pane only after its manager escalated the
// same stop at the same commit. The check runs the epic CLI against a real git checkout with a task
// worktree, as a container worker has one.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { addWorker, approvalRouteForTask } from "../../src/core/epics.js";
import { approvalFile, projectKeyFor } from "../../src/core/manager-approval.js";
import {
  EPIC,
  TASK,
  captured,
  cli,
  escalate,
  git,
  hookOut,
  makeProject,
  removeProject,
  runPost,
  type Ctx,
} from "../helpers/escalation-219.js";

const WORKER = "w-219";

function unreachable(ctx: Ctx, runtime: "docker" | undefined, commit = ctx.commit) {
  return cli(
    ctx,
    ["approval-request", "--task", TASK, "--stop", "commit", "--commit", commit, "--from", WORKER, "--unreachable"],
    runtime
  );
}

function epicState(ctx: Ctx): { unreachable?: Record<string, { escalated?: boolean }> } {
  return JSON.parse(fs.readFileSync(path.join(ctx.root, ".claude", "epics", EPIC, "state.json"), "utf8"));
}

let ctx: Ctx;

beforeEach(() => {
  ctx = makeProject("maestro-219-fallback-");
  // A container worker that approves through its manager: its checkout is the task worktree.
  git(ctx, "worktree", "add", "-q", "-b", "task-219", `${ctx.root}-task-219`);
  addWorker(ctx.root, EPIC, WORKER, TASK, undefined, {
    runtime: "docker",
    manager_approval: true,
    approvals_in_manager: false,
  });
});

afterEach(() => {
  removeProject(ctx);
  fs.rmSync(`${ctx.root}-task-219`, { recursive: true, force: true });
});

describe("a container worker falls back to asking the user only after its manager escalated (219)", () => {
  it("with no pending escalation the fallback is refused: the manager has not escalated", () => {
    const r = unreachable(ctx, "docker");
    expect(r.status).toBe(1);
    expect(`${r.stdout}${r.stderr}`).toMatch(/has not escalated/);
    expect(epicState(ctx).unreachable?.[TASK]?.escalated).toBeFalsy();
  });

  it("after the manager escalated the same stop at the same commit, the fallback is accepted", () => {
    escalate(ctx, "commit");
    const r = unreachable(ctx, "docker");
    expect(r.status).toBe(4);
    expect(`${r.stdout}${r.stderr}`).toMatch(/FALLBACK/);
    expect(epicState(ctx).unreachable?.[TASK]?.escalated).toBe(true);
    expect(
      approvalRouteForTask(ctx.root, TASK, { version: 3, manager_approval: true, approvals_in_manager: false }, true)
        .route
    ).toBe("ask-here");
  });

  it("an escalation at another commit does not open the fallback for this commit", () => {
    escalate(ctx, "commit");
    git(ctx, "commit", "--allow-empty", "-q", "-m", "a later commit");
    const later = git(ctx, "rev-parse", "HEAD");
    const r = unreachable(ctx, "docker", later);
    expect(r.status).not.toBe(4);
    expect(`${r.stdout}${r.stderr}`).not.toMatch(/FALLBACK/);
    expect(epicState(ctx).unreachable?.[TASK]?.escalated).toBeFalsy();
  });

  it("a failed record write is reported as not recorded, and the fallback is still accepted", () => {
    const question = escalate(ctx, "commit");
    // A folder where the answer's record file goes: the recording cannot write it.
    const key = { project: projectKeyFor(ctx.root), epic: EPIC, task: TASK, stop: "commit" as const };
    fs.mkdirSync(approvalFile(ctx.approvals, key), { recursive: true });
    const answer = runPost(ctx, captured(ctx, "answers-map.json", question, "Approve"));
    expect(hookOut(answer.stdout)?.systemMessage).toMatch(/NOT recorded/);
    const r = unreachable(ctx, "docker");
    expect(r.status).toBe(4);
    expect(`${r.stdout}${r.stderr}`).toMatch(/FALLBACK/);
  });
});
