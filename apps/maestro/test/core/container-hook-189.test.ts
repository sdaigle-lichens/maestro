// `189` through the INSTALLED human-review gate (.claude/scripts/maestro-human-review-gate.cjs): in a
// container with manager approval on, the approval guidance in the denial is judged against the TASK
// WORKTREE's HEAD (taskHeadCommit), never the main checkout's. Real repo and worktree, real approval
// records written by the installed epic CLI, a real session state file. Nothing mocked.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { sessionPathsFor } from "../../src/core/session-paths.js";
import { setupEpicRepo, TASK, CONTAINER, type EpicRepo } from "../helpers/worker-epic-189.js";
import { pinnedEnv } from "../helpers/env.js";

const SID = "sess-189-gate";
// The approved guidance (approvalGuidance, ok branch). The refused branch ALSO says "Do not ask the user", so it is not a marker.
const GUIDANCE_OK = "A manager approval record covers the";

let tmp: string;
let repo: EpicRepo;

beforeEach(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-189-hook-")));
  repo = await setupEpicRepo(tmp);
  // The worker is at its human review: the plan's review step is the current one.
  const state = JSON.stringify({
    active_task: TASK,
    plan: {
      steps: [
        { label: "@backend", status: "done" },
        { label: "human review", status: "pending" },
      ],
    },
  });
  for (const dir of [repo.root, repo.wt]) {
    const sess = sessionPathsFor(path.join(dir, ".claude"), SID)!;
    fs.mkdirSync(sess.dir, { recursive: true });
    fs.writeFileSync(sess.state, state);
    // The round's review file comes first: the gate's file check precedes the manager-approval branch (132).
    fs.writeFileSync(path.join(dir, ".claude", "maestro-tasks", "189-x.review.md"), "## Changed\n");
  }
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function approve(commit: string) {
  const a = repo.cli([
    "approve",
    "--task",
    TASK,
    "--stop",
    "human review",
    "--commit",
    commit,
    "--decision",
    "approved",
    "--suite",
    "green",
  ]);
  expect(a.status, a.stderr).toBe(0);
}

/**
 * Fire the installed gate of the checkout at `scriptRoot` (its own .claude/scripts copy, as a worker runs it)
 * for an AskUserQuestion from `cwd`; returns the denial reason, or null when allowed.
 */
function gate(cwd: string, extra: Record<string, string> = {}, scriptRoot: string = repo.root): string | null {
  const env = pinnedEnv(repo.home, {
    CLAUDE_PROJECT_DIR: repo.root,
    MAESTRO_APPROVALS_DIR: repo.approvals,
    CLAUDE_CODE_SESSION_ID: SID,
    ...extra,
  });
  if (!("MAESTRO_WORKER_RUNTIME" in extra)) delete env.MAESTRO_WORKER_RUNTIME;
  const r = spawnSync("node", [path.join(scriptRoot, ".claude", "scripts", "maestro-human-review-gate.cjs")], {
    input: JSON.stringify({
      cwd,
      session_id: SID,
      hook_event_name: "PreToolUse",
      tool_name: "AskUserQuestion",
      tool_input: {},
    }),
    encoding: "utf8",
    env,
  });
  expect(r.status).toBe(0);
  if (!r.stdout.trim()) return null;
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  expect(out.permissionDecision).toBe("deny");
  return out.permissionDecisionReason as string;
}

describe("the human-review gate in a container judges the task worktree's HEAD (189)", () => {
  it("a record for the task worktree's HEAD is the guidance that lets the worker stop asking", () => {
    approve(repo.taskHead);

    const reason = gate(repo.root, CONTAINER);

    expect(reason).toContain("manager approval is on");
    expect(reason).toContain(GUIDANCE_OK);
    expect(reason).toContain(`on commit ${repo.taskHead}`);
  });

  it("a record only for the main checkout's HEAD does not count: the guidance is not the approved one", () => {
    approve(repo.mainHead);

    const reason = gate(repo.root, CONTAINER);

    expect(reason).toContain("manager approval is on");
    expect(reason).toContain("No matching approval");
    expect(reason).not.toContain(GUIDANCE_OK);
  });

  it("with no task worktree, nothing is approved: the guidance is not the approved one, even with a record for main's HEAD", () => {
    approve(repo.mainHead);
    fs.rmSync(repo.wt, { recursive: true, force: true });
    const prune = spawnSync("git", ["-C", repo.root, "worktree", "prune"], { encoding: "utf8" });
    expect(prune.status).toBe(0);

    const reason = gate(repo.root, CONTAINER);

    expect(reason).toContain("manager approval is on");
    expect(reason).not.toContain(GUIDANCE_OK);
  });

  it("fired from inside the task worktree, the same record for the worktree's HEAD is still the one judged", () => {
    approve(repo.taskHead);

    const reason = gate(repo.wt, CONTAINER, repo.wt);

    expect(reason).toContain("manager approval is on");
    expect(reason).toContain(GUIDANCE_OK);
  });

  it("a host run never takes the manager-approval branch: with the review file written, the question is allowed", () => {
    approve(repo.taskHead);

    const reason = gate(repo.root);

    expect(reason).toBeNull();
  });
});
