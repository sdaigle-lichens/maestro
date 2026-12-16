// `219`: every case where an answered escalation is NOT recorded says so in the manager session, with
// the reason, and never says it was recorded. Each early return of the recording path has its own
// test, and the plugin copy of the hook stands down when the project registers it.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { addWorker } from "../../src/core/epics.js";
import { approvalFile, projectKeyFor, readApproval, readPendingEscalation } from "../../src/core/manager-approval.js";
import {
  EPIC,
  GATE,
  LIB,
  TASK,
  WORKER_SID,
  captured,
  escalate,
  hookOut,
  makeProject,
  removeProject,
  runPost,
  type Ctx,
} from "../helpers/escalation-219.js";

const key = (ctx: Ctx) => ({ project: projectKeyFor(ctx.root), epic: EPIC, task: TASK, stop: "commit" as const });

/** A copy of the plugin's hook script in a folder of its own, with the given libs beside it. */
function brokenCopy(ctx: Ctx, name: string, libs: (dest: string) => void): string {
  const dir = path.join(ctx.tmp, name, "scripts");
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(GATE, path.join(dir, "maestro-human-review-gate.js"));
  libs(dir);
  return path.join(dir, "maestro-human-review-gate.js");
}

function expectNotRecorded(r: { status: number | null; stdout: string }, reason: RegExp) {
  expect(r.status).toBe(0);
  const out = hookOut(r.stdout);
  expect(out).not.toBeNull();
  expect(out?.systemMessage).toMatch(/NOT recorded/);
  expect(out?.systemMessage).toMatch(reason);
  expect(out?.systemMessage).toMatch(/do not tell the worker an answer is recorded/);
  expect(out?.hookSpecificOutput?.additionalContext).toMatch(/NOT recorded/);
  expect(out?.hookSpecificOutput?.additionalContext).not.toMatch(/^Recorded the user/);
}

let ctx: Ctx;

beforeEach(() => {
  ctx = makeProject("maestro-219-visible-");
  addWorker(ctx.root, EPIC, "w-219", TASK, undefined, {
    runtime: "host",
    manager_approval: false,
    approvals_in_manager: true,
  });
});
afterEach(() => removeProject(ctx));

describe("an answered escalation that is not recorded says why, in the manager session (219)", () => {
  it("(a) the epic bundle is missing: the reason names it", () => {
    const question = escalate(ctx, "commit");
    const script = brokenCopy(ctx, "no-epic", (dest) => {
      const lib = path.join(dest, "lib");
      fs.cpSync(LIB, lib, { recursive: true });
      fs.rmSync(path.join(lib, "maestro-epic.cjs"));
    });
    const r = runPost(ctx, captured(ctx, "answers-map.json", question, "Approve"), script);
    expectNotRecorded(r, /epic bundle/);
    expect(readApproval(ctx.approvals, key(ctx))).toBeNull();
    expect(readPendingEscalation(ctx.approvals, key(ctx))).not.toBeNull();
  });

  it("(b) the marker names an unknown stop: the reason says the marker could not be read", () => {
    const question = `[approval-escalation:${TASK}:bogus] Approve the stop?`;
    const r = runPost(ctx, captured(ctx, "answers-map.json", question, "Approve"));
    expectNotRecorded(r, /marker could not be read/);
    expect(readApproval(ctx.approvals, key(ctx))).toBeNull();
  });

  it("(c) a free-text answer: the reason quotes the answer and the response shape", () => {
    const question = escalate(ctx, "commit");
    const r = runPost(ctx, captured(ctx, "answers-map.json", question, "maybe later"));
    expectNotRecorded(
      r,
      /not read as a clear Approve or Reject \(saw "maybe later", from a object response with keys questions, answers\)/
    );
    expect(readPendingEscalation(ctx.approvals, key(ctx))).not.toBeNull();
  });

  it("(c) an unknown response shape: the reason quotes the response shape", () => {
    const question = escalate(ctx, "commit");
    const r = runPost(ctx, captured(ctx, "unknown-shape.json", question, "Approve"));
    expectNotRecorded(r, /from a object response with keys status, result/);
  });

  it("(d) a worker session is not the manager: the reason says only the manager records the answer", () => {
    const question = escalate(ctx, "commit");
    const r = runPost(ctx, captured(ctx, "answers-map.json", question, "Approve", WORKER_SID));
    expectNotRecorded(r, /not the recorded manager of the epic that holds/);
    expect(readApproval(ctx.approvals, key(ctx))).toBeNull();
  });

  it("(d) a task in no epic: the same reason, naming that the task is in no epic", () => {
    const question = escalate(ctx, "commit");
    fs.writeFileSync(
      path.join(ctx.root, ".claude", "maestro-tasks", "status.json"),
      JSON.stringify({ [TASK]: { status: "ready" } })
    );
    const r = runPost(ctx, captured(ctx, "answers-map.json", question, "Approve"));
    expectNotRecorded(r, /or that task is in no epic/);
  });

  it("(e) no escalation is pending for the stop: the reason says so", () => {
    const question = `[approval-escalation:${TASK}:commit] Approve the commit ${ctx.commit}?`;
    const r = runPost(ctx, captured(ctx, "answers-map.json", question, "Approve"));
    expectNotRecorded(r, /no escalation is pending for this stop/);
    expect(readApproval(ctx.approvals, key(ctx))).toBeNull();
  });

  it("(f) the question names a different commit from the pending escalation: the reason names the pending commit", () => {
    const question = escalate(ctx, "commit");
    const other = question.split(ctx.commit).join("2222222aaaaaaa");
    const r = runPost(ctx, captured(ctx, "answers-map.json", other, "Approve"));
    expectNotRecorded(r, new RegExp(`does not name the pending commit ${ctx.commit}`));
    expect(readApproval(ctx.approvals, key(ctx))).toBeNull();
  });

  it("(g) the record cannot be written: the thrown error is reported as recording failed", () => {
    const question = escalate(ctx, "commit");
    // A folder where the record file goes: the atomic rename onto it throws.
    fs.mkdirSync(approvalFile(ctx.approvals, key(ctx)), { recursive: true });
    const r = runPost(ctx, captured(ctx, "answers-map.json", question, "Approve"));
    expectNotRecorded(r, /recording failed/);
    expect(readPendingEscalation(ctx.approvals, key(ctx))).not.toBeNull();
  });

  it("(h) the hook cannot load its bundle: the outer catch still says it was not recorded", () => {
    const question = escalate(ctx, "commit");
    const script = brokenCopy(ctx, "no-bundle", () => {});
    const r = runPost(ctx, captured(ctx, "answers-map.json", question, "Approve"), script);
    expectNotRecorded(r, /the hook failed/);
    expect(readApproval(ctx.approvals, key(ctx))).toBeNull();
  });
});

describe("the hook stays silent where no escalation is involved (219)", () => {
  it("a PostToolUse AskUserQuestion without the marker prints nothing", () => {
    const r = runPost(ctx, captured(ctx, "answers-map.json", "Commit with this message?", "Yes"));
    expect(r.status).toBe(0);
    expect(r.stdout).toBe("");
  });

  it("the plugin copy stands down silently when the project registers the hook itself", () => {
    const question = escalate(ctx, "commit");
    const settings = path.join(ctx.root, ".claude", "settings.json");
    fs.writeFileSync(
      settings,
      JSON.stringify({
        hooks: {
          PostToolUse: [
            {
              matcher: "AskUserQuestion",
              hooks: [
                {
                  type: "command",
                  command: 'node "$CLAUDE_PROJECT_DIR"/.claude/scripts/maestro-human-review-gate.cjs',
                },
              ],
            },
          ],
        },
      })
    );
    // `290`: the plugin copy yields only when the project's own copy (the twin) exists to run instead.
    fs.mkdirSync(path.join(ctx.root, ".claude", "scripts"), { recursive: true });
    fs.writeFileSync(path.join(ctx.root, ".claude", "scripts", "maestro-human-review-gate.cjs"), "");
    const r = runPost(ctx, captured(ctx, "answers-map.json", question, "Approve"));
    expect(r.status).toBe(0);
    expect(r.stdout).toBe("");
    expect(readApproval(ctx.approvals, key(ctx))).toBeNull();
    expect(readPendingEscalation(ctx.approvals, key(ctx))).not.toBeNull();
  });
});
