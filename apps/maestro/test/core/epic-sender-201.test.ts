// `201`: `approval-request` without `--from` neither crashes (`sender?.trim is not a function`) nor
// records a stranger: it uses the session's own stored name, else the claim's session name, and
// otherwise refuses naming `--from`. Real plugin script, real epic tracker and claim file.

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
const REQUEST = ["approval-request", "--task", TASK, "--stop", "human review", "--commit", COMMIT];

let tmp: string;
let root: string;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-201-sender-")));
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
  // A manager session that is open, so the request is written rather than falling back.
  const mgr = path.join(root, ".claude", "maestro_sessions", "mgr-201-session");
  fs.mkdirSync(mgr, { recursive: true });
  fs.writeFileSync(
    path.join(mgr, "session.json"),
    JSON.stringify({ session_name: "maestro-mgr-abcd1234", session_name_role: "manager" })
  );
  fs.writeFileSync(path.join(mgr, "heartbeat"), "");
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function cli(args: string[]) {
  const env = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals") });
  env.CLAUDE_PROJECT_DIR = root;
  delete env.MAESTRO_WORKER_RUNTIME;
  return spawnSync("node", [CLI, ...args], { cwd: root, encoding: "utf8", env });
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

const reports = () => {
  const state = JSON.parse(fs.readFileSync(path.join(root, ".claude", "epics", EPIC, "state.json"), "utf8"));
  return state.log.filter((e: { kind: string }) => e.kind === "report") as { from?: string }[];
};

describe("approval-request without --from (201)", () => {
  it("falls back to the claim's session name and does not crash", () => {
    writeClaim("claimed-worker");
    const r = cli(REQUEST);
    expect(r.stderr).not.toContain("trim is not a function");
    expect(r.status).toBe(0);
    expect(reports().map((e) => e.from)).toEqual(["claimed-worker"]);
  });

  it("uses --from when it is passed", () => {
    writeClaim("claimed-worker");
    const r = cli([...REQUEST, "--from", "typed-worker"]);
    expect(r.status).toBe(0);
    expect(reports().map((e) => e.from)).toEqual(["typed-worker"]);
  });

  it("refuses, naming --from, when the claim has no session name either, and writes nothing", () => {
    writeClaim(null);
    const r = cli(REQUEST);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("--from");
    expect(r.stderr).not.toContain("trim is not a function");
    expect(reports()).toEqual([]);
  });

  it("refuses, naming --from, when the task has no claim", () => {
    const r = cli(REQUEST);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("--from");
    expect(reports()).toEqual([]);
  });
});
