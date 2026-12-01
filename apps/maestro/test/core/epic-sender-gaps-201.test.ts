// `201` gap tests (QA): the sender crash (`sender?.trim is not a function`) only fired when the
// CALLING session had a stored name, because `flags.from || ownName()` handed the {name, role}
// record to writeReport. The sibling tests in epic-sender-201.test.ts run without a session id, so
// they never reached that path. These run with a stored worker name, and cover `report` and
// `review-request` without --from. Real plugin script, real epic tracker, real session.json.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { pinnedEnv } from "../helpers/env.js";

const CLI = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-epic.cjs");

const TASK = "201-foo.md";
const EPIC = "e201";
const COMMIT = "4ff5480";
const OWN_SESSION = "w201-own-session";
const OWN_NAME = "worker-own-name";
const REQUEST = ["approval-request", "--task", TASK, "--stop", "human review", "--commit", COMMIT];

let tmp: string;
let root: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-201-gaps-")));
  root = path.join(tmp, "proj");
  const tasks = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(path.join(tasks, "claims"), { recursive: true });
  fs.writeFileSync(
    path.join(root, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, approvals_in_manager: true })
  );
  fs.writeFileSync(path.join(tasks, "status.json"), JSON.stringify({ [TASK]: { status: "ready", epic: EPIC } }));
  const epicDir = path.join(root, ".claude", "epics", EPIC);
  fs.mkdirSync(epicDir, { recursive: true });
  fs.writeFileSync(
    path.join(epicDir, "state.json"),
    JSON.stringify({
      created_at: "2026-01-01T00:00:00.000Z",
      manager: { name: "maestro-mgr-abcd1234" },
      workers: [],
      log: [],
    })
  );
  // The calling (worker) session has a custom stored name: this is what triggered the crash.
  const own = path.join(root, ".claude", "maestro_sessions", OWN_SESSION);
  fs.mkdirSync(own, { recursive: true });
  fs.writeFileSync(
    path.join(own, "session.json"),
    JSON.stringify({ session_name: OWN_NAME, session_name_role: "worker" })
  );
  fs.writeFileSync(path.join(own, "heartbeat"), "");
  // A manager session that is open, so requests are written rather than falling back.
  const mgr = path.join(root, ".claude", "maestro_sessions", "mgr-201-session");
  fs.mkdirSync(mgr, { recursive: true });
  fs.writeFileSync(
    path.join(mgr, "session.json"),
    JSON.stringify({ session_name: "maestro-mgr-abcd1234", session_name_role: "manager" })
  );
  fs.writeFileSync(path.join(mgr, "heartbeat"), "");
  // A review request must name the task's review file (`<task>.review[-N].md`).
  fs.writeFileSync(path.join(tasks, "201-foo.review.md"), "# review brief\n");
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function cli(args: string[], opts: { session?: string | null; input?: string } = {}) {
  const env = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals") });
  env.CLAUDE_PROJECT_DIR = root;
  delete env.MAESTRO_WORKER_RUNTIME;
  if (opts.session === null) delete env.CLAUDE_CODE_SESSION_ID;
  else env.CLAUDE_CODE_SESSION_ID = opts.session ?? OWN_SESSION;
  return spawnSync("node", [CLI, ...args], { cwd: root, encoding: "utf8", env, input: opts.input ?? "" });
}

function writeClaim(sessionName: string | null) {
  fs.writeFileSync(
    path.join(root, ".claude", "maestro-tasks", "claims", `${TASK}.json`),
    JSON.stringify({
      session_id: "w-201",
      claimed_at: "2026-01-01T00:00:00.000Z",
      ...(sessionName ? { session_name: sessionName } : {}),
    })
  );
}

const epicLog = () => {
  const state = JSON.parse(fs.readFileSync(path.join(root, ".claude", "epics", EPIC, "state.json"), "utf8"));
  return state.log as { kind: string; from?: string }[];
};

describe("approval-request from a session with a stored name, no --from (201 gap)", () => {
  it("does not crash and records the session's own stored name", () => {
    writeClaim("claimed-worker");
    const r = cli(REQUEST);
    expect(r.stderr).not.toContain("trim is not a function");
    expect(r.status).toBe(0);
    expect(
      epicLog()
        .filter((e) => e.kind === "report")
        .map((e) => e.from)
    ).toEqual([OWN_NAME]);
  });
});

describe("report without --from (201 gap)", () => {
  const BODY = "outcome: partial\nfindings: none\n";

  it("from a session with a stored name: no crash, records that name", () => {
    writeClaim("claimed-worker");
    const r = cli(["report", "--task", TASK, "--file", "-"], { input: BODY });
    expect(r.stderr).not.toContain("trim is not a function");
    expect(r.status).toBe(0);
    expect(
      epicLog()
        .filter((e) => e.kind === "report")
        .map((e) => e.from)
    ).toEqual([OWN_NAME]);
  });

  it("with no session id: no crash, falls back to the claim's session name", () => {
    writeClaim("claimed-worker");
    const r = cli(["report", "--task", TASK, "--file", "-"], { input: BODY, session: null });
    expect(r.stderr).not.toContain("trim is not a function");
    expect(r.status).toBe(0);
    expect(
      epicLog()
        .filter((e) => e.kind === "report")
        .map((e) => e.from)
    ).toEqual(["claimed-worker"]);
  });
});

describe("review-request without --from (201 gap)", () => {
  const REVIEW = ["review-request", "--task", TASK, "--file", ".claude/maestro-tasks/201-foo.review.md"];

  it("from a session with a stored name: no crash, records that name", () => {
    writeClaim("claimed-worker");
    const r = cli(REVIEW);
    expect(r.stderr, r.stdout).not.toContain("trim is not a function");
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
    expect(epicLog().find((e) => e.kind === "review")?.from).toBe(OWN_NAME);
  });

  it("with no session id and no claim name: no crash", () => {
    writeClaim(null);
    const r = cli(REVIEW, { session: null });
    expect(r.stderr, r.stdout).not.toContain("trim is not a function");
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
  });
});
