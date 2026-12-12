// `190`: the human-review gate must stop the step from ANY folder of the checkout or of the task
// worktree, not only from their roots. Real repo, real linked worktree, the real plugin script, and
// the session state laid out as `maestro-task-status.cjs worktree` leaves it (a worktree.json pointer
// in the main checkout, the state in the worktree).

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { sessionPathsFor, SESSION_WORKTREE_NAME } from "../../src/core/session-paths.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const script = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-human-review-gate.js");
const SID = "gate-190-session";
const TASK = "190-foo.md";
const atReview = {
  active_task: TASK,
  workflow: "Feature",
  plan: {
    steps: [
      { label: "@backend", status: "done" },
      { label: "human review", status: "pending" },
    ],
  },
};

let tmp: string;
let root: string;

const git = (cwd: string, ...args: string[]) => {
  const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    encoding: "utf8",
    env: pinnedEnv(tmp),
  });
  expect(r.status, r.stderr).toBe(0);
};

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-190-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".claude", "maestro-tasks"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify({ version: 3 }));
  // A package folder with its own `.claude/`, as `apps/maestro/` has in this repo.
  fs.mkdirSync(path.join(root, "apps", "web", ".claude"), { recursive: true });
  fs.writeFileSync(path.join(root, "apps", "web", ".claude", "keep"), "");
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function writeState(checkout: string, state: unknown) {
  const sess = sessionPathsFor(path.join(checkout, ".claude"), SID)!;
  fs.mkdirSync(sess.dir, { recursive: true });
  fs.writeFileSync(sess.state, typeof state === "string" ? state : JSON.stringify(state));
}

/** A linked worktree holding the session's state, pointed at from the main checkout. */
function intoWorktree(state: object): string {
  git(root, "init", "-q");
  git(root, "add", "-A");
  git(root, "commit", "-qm", "init");
  const wt = path.join(tmp, "proj-task-190");
  git(root, "worktree", "add", "-q", wt, "-b", "task-190");
  writeState(wt, { ...state, worktree: { path: wt, branch: "task-190", main_root: root } });
  const mainDir = path.join(root, ".claude", "maestro_sessions", SID);
  fs.mkdirSync(mainDir, { recursive: true });
  fs.writeFileSync(
    path.join(mainDir, SESSION_WORKTREE_NAME),
    JSON.stringify({ path: wt, branch: "task-190", task: TASK, main_root: root })
  );
  return wt;
}

function ask(cwd: string, projectDir: string = cwd) {
  const r = runScript([script], {
    input: JSON.stringify({
      cwd,
      session_id: SID,
      hook_event_name: "PreToolUse",
      tool_name: "AskUserQuestion",
      tool_input: {},
    }),
    encoding: "utf8",
    env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: projectDir }),
  });
  expect(r.status, r.stderr).toBe(0);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null;
}

describe("the human-review gate from any folder of the checkout (190)", () => {
  // CLAUDE_PROJECT_DIR is the session's own folder here: a worker STARTED in the subfolder.
  it.each([".", "apps", "apps/web"])("stops the step from the checkout's %s", (sub) => {
    writeState(root, atReview);
    const out = ask(path.join(root, sub));
    expect(out?.permissionDecision).toBe("deny");
    expect(out?.permissionDecisionReason).toContain(path.join(root, ".claude", "maestro-tasks", "190-foo.review.md"));
  });

  it.each([".", "apps", "apps/web"])("stops the step from the task worktree's %s", (sub) => {
    const wt = intoWorktree(atReview);
    const out = ask(path.join(wt, sub));
    expect(out?.permissionDecision).toBe("deny");
    expect(out?.permissionDecisionReason).toContain(path.join(wt, ".claude", "maestro-tasks", "190-foo.review.md"));
  });

  it("lets the question through from a subfolder once the review file exists", () => {
    writeState(root, atReview);
    fs.writeFileSync(path.join(root, ".claude", "maestro-tasks", "190-foo.review.md"), "## Changed\n");
    expect(ask(path.join(root, "apps", "web"))).toBeNull();
  });

  it("asks the user when the session state cannot be read", () => {
    writeState(root, "{not json");
    expect(ask(path.join(root, "apps", "web"))?.permissionDecision).toBe("ask");
  });

  it("asks the user when the worktree pointer leads nowhere", () => {
    const wt = intoWorktree(atReview);
    fs.rmSync(wt, { recursive: true, force: true });
    expect(ask(path.join(root, "apps", "web"))?.permissionDecision).toBe("ask");
  });

  it("still stops the step when the session moved outside the project", () => {
    writeState(root, atReview);
    expect(ask(tmp, root)?.permissionDecision).toBe("deny");
  });

  it("resolves the project from a symlink to a subfolder", () => {
    writeState(root, atReview);
    const link = path.join(tmp, "link-web");
    fs.symlinkSync(path.join(root, "apps", "web"), link);
    expect(ask(link)?.permissionDecision).toBe("deny");
  });

  it("asks from a subfolder when a run has recorded a workflow but no plan", () => {
    writeState(root, { workflow: "Feature", active_task: TASK });
    expect(ask(path.join(root, "apps", "web"))?.permissionDecision).toBe("ask");
  });

  it("stays silent for a session that is not in a run, and for a project without Maestro", () => {
    expect(ask(path.join(root, "apps", "web"))).toBeNull(); // no session state
    writeState(root, { session_name: "maestro-mgr-1234" });
    expect(ask(path.join(root, "apps", "web"))).toBeNull();
    const plain = path.join(tmp, "plain");
    fs.mkdirSync(plain);
    expect(ask(plain)).toBeNull();
  });
});

describe("the other gate hooks from a subfolder (190)", () => {
  const hook = (name: string, payload: object) =>
    runScript([path.join(path.dirname(script), name)], {
      input: JSON.stringify({ session_id: SID, hook_event_name: "PreToolUse", ...payload }),
      encoding: "utf8",
      env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root }),
    });
  const write = (cwd: string, file: string, agent?: string) =>
    hook("maestro-channel-write-guard.js", {
      cwd,
      agent_type: agent,
      tool_name: "Write",
      tool_input: { file_path: file },
    }).stdout;

  it("keeps a worktree run out of the main checkout", () => {
    const wt = intoWorktree(atReview);
    for (const cwd of [path.join(root, "apps", "web"), path.join(wt, "apps", "web")]) {
      expect(write(cwd, path.join(root, "apps", "x.ts"))).toContain('"deny"');
      expect(write(cwd, path.join(wt, "apps", "x.ts"))).toBe("");
    }
  });

  it("gives a confined agent the project's own channel lanes", () => {
    writeState(root, atReview);
    const cwd = path.join(root, "apps", "web");
    const lane = path.join(".claude", "channels", "task-190", "test", "reviewer.1.md");
    expect(write(cwd, path.join(root, lane), "reviewer")).toBe("");
    expect(write(cwd, path.join(cwd, lane), "reviewer")).toContain('"deny"');
  });

  it("keeps a meeting participant in the meeting directory", () => {
    writeState(root, { meeting: { id: "m1", mode: "review", dir: "meeting", participants: ["backend"] } });
    expect(write(path.join(root, "apps", "web"), path.join(root, "a.ts"), "backend")).toContain('"deny"');
  });

  it("answers the readiness check the same from a subfolder as from the root", () => {
    const check = (cwd: string) => {
      const r = hook("maestro-step0.js", { cwd, tool_name: "Skill", tool_input: { skill: "maestro" } });
      return [r.status, r.stderr, r.stdout];
    };
    expect(check(path.join(root, "apps", "web"))).toEqual(check(root));
  });
});
