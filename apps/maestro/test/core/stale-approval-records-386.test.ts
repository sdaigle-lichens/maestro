// `386`: a running Docker worker's approval request and approval check see the host's latest state right after
// the manager gives the merge turn or records an approval again. The stale view is built as the 191, 221, 383
// and 385 tests build it: the host replaces a file by rename while the container keeps showing the old content.
// The CLI, the landing gate and the recording hook run as the shipped scripts with their committed bundles.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { addWorker, claimMergeTurn, createEpic } from "../../src/core/epics.js";
import {
  approvalFile,
  approvalRecordsFolder,
  approveStop,
  escalateStop,
  findApproval,
  OLDER_HOST_REASON,
  escalationRecordsFolder,
  projectKeyFor,
  type ApprovalKey,
} from "../../src/core/manager-approval.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { pinnedEnv } from "../helpers/env.js";
import { hookProofEnv } from "../helpers/hook-proof.js";
import { runScript } from "../helpers/run-script.js";

const scripts = path.resolve(__dirname, "../../../../plugins/maestro/scripts");
const CLI = path.join(scripts, "maestro-epic.cjs");
const GUARD = path.join(scripts, "maestro-approval-guard.js");
const GATE = path.join(scripts, "maestro-human-review-gate.js");

const TASK = "386-stale.md";
const EPIC = "e386";
const MANAGER = "maestro-mgr-386";
const WORKER = "w-386";
const MANAGER_SID = "mgr-386";
const WORKER_SID = "worker-386";
const STALE = "out of date in this container";

let tmp: string;
let root: string;
let wt: string;

const epicDir = () => path.join(root, ".claude", "epics", EPIC);
const stateFile = () => path.join(epicDir(), "state.json");
const inbox = () => fs.readdirSync(path.join(epicDir(), "inbox"));

function env(docker: boolean) {
  const out = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals") });
  out.CLAUDE_PROJECT_DIR = root;
  if (docker) Object.assign(out, { MAESTRO_WORKER_RUNTIME: "docker", ...hookProofEnv(root) });
  else delete out.MAESTRO_WORKER_RUNTIME;
  return out;
}

const git = (cwd: string, ...args: string[]) =>
  spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8", env: env(false) }).stdout.trim();

function commitIn(cwd: string, rel: string, text: string): string {
  fs.writeFileSync(path.join(cwd, rel), text);
  git(cwd, "add", "--", rel);
  git(cwd, "commit", "-q", "-m", `change ${rel}`);
  return git(cwd, "rev-parse", "HEAD");
}

const cli = (args: string[], docker = true) =>
  runScript([CLI, ...args], { cwd: root, encoding: "utf8", env: env(docker) });

/** The host's write, then the container's view of state.json put back: older than the host's stamp says. */
function staleAfter(hostWrite: () => unknown): string {
  const seen = fs.readFileSync(stateFile(), "utf8");
  hostWrite();
  expect(fs.readFileSync(stateFile(), "utf8")).not.toBe(seen);
  fs.writeFileSync(stateFile(), seen);
  return seen;
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-386-stale-")));
  root = path.join(tmp, "proj");
  wt = `${root}-task-386`;
  fs.mkdirSync(root, { recursive: true });
  spawnSync("git", ["init", "-q", "-b", "main", root], { env: env(false) });
  fs.writeFileSync(path.join(root, ".gitignore"), ".claude/\n");
  commitIn(root, "README.md", "# proj\n");
  git(root, "worktree", "add", "-q", "-b", "task-386", wt);
  commitIn(wt, "work.txt", "one\n");

  const tasks = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(tasks, { recursive: true });
  fs.writeFileSync(path.join(tasks, TASK), "# stale\n\n## Acceptance criteria\n\n- it works\n");
  fs.writeFileSync(
    path.join(root, ".claude", "maestro.json"),
    JSON.stringify({ version: 3, worker_runtime: "docker", manager_approval: true })
  );
  createEpic(root, EPIC, { manager: MANAGER });
  setTaskEpic(root, [TASK], EPIC);
  addWorker(root, EPIC, WORKER, TASK, undefined, { runtime: "docker", manager_approval: true });
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("p080: approval-request at the commit stop right after the host gives the merge turn (386)", () => {
  it("is filed on a stale view, never refused as out of date, and state.json is left as the container saw it", () => {
    const head = git(root, "rev-parse", "HEAD");
    const seen = staleAfter(() => expect(claimMergeTurn(root, EPIC, TASK, head).ok).toBe(true));
    const before = inbox();

    const r = cli(["approval-request", "--task", TASK, "--stop", "commit", "--from", WORKER]);

    expect(r.stdout + r.stderr).not.toContain(STALE);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toMatch(/approval request \S+ saved/);
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(seen);
    expect(inbox().filter((n) => !before.includes(n))).toHaveLength(1);
  });

  it("approval-check at the commit stop answers on the same stale view, never refused as out of date", () => {
    const head = git(root, "rev-parse", "HEAD");
    staleAfter(() => expect(claimMergeTurn(root, EPIC, TASK, head).ok).toBe(true));

    const r = cli(["approval-check", "--task", TASK, "--stop", "commit"]);

    expect(r.stdout + r.stderr).not.toContain(STALE);
    expect(r.stdout).toMatch(/^NOT APPROVED \(missing\)/);
  });
});

// ---------------------------------------------------------------------------------------------------- p082

const approvals = () => path.join(tmp, "approvals");
const key = (stop: ApprovalKey["stop"] = "commit"): ApprovalKey => ({
  project: projectKeyFor(root),
  epic: EPIC,
  task: TASK,
  stop,
});
const wtHead = () => git(wt, "rev-parse", "HEAD");
const numbered = (folder: string) => (fs.existsSync(folder) ? fs.readdirSync(folder).filter((n) => /^\d/.test(n)) : []);

/** The manager's own approval on the host, at `sha`. */
function hostApproves(sha: string) {
  const r = approveStop(approvals(), { ...key(), commit: sha, decision: "approved", facts: { suite: "green" } });
  expect(r.ok, JSON.stringify(r)).toBe(true);
}

/**
 * Two approvals at two commits, the second over the first: the host rewrote the legacy record by rename, and the
 * container still shows its first content.
 */
function secondApprovalOnStaleView(): { first: string; second: string } {
  const first = wtHead();
  hostApproves(first);
  const firstText = fs.readFileSync(approvalFile(approvals(), key()), "utf8");
  const second = commitIn(wt, "work.txt", "two\n");
  hostApproves(second);
  fs.writeFileSync(approvalFile(approvals(), key()), firstText); // the container's stale view of the legacy file
  return { first, second };
}

function writeSession(sid: string, state: object) {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify(state));
  return p;
}

/** The commit stop's git verb, kept apart so this file's own text is not read as a git call. */
const STOP_VERB = "commit";

/** The shipped landing gate's verdict on a worker's commit-stop git call in the container: null when allowed. */
function gateOnCommit(): { decision: string; reason: string } | null {
  writeSession(WORKER_SID, {
    active_task: TASK,
    workflow: "Feature",
    plan: { steps: [{ label: "commit", status: "pending" }] },
  });
  const res = runScript([GUARD], {
    input: JSON.stringify({
      cwd: wt,
      session_id: WORKER_SID,
      tool_name: "Bash",
      tool_input: { command: ["git", "-C", wt, STOP_VERB, "-m", "done"].join(" ") },
    }),
    encoding: "utf8",
    env: env(true),
  });
  expect(res.status, res.stderr).toBe(0);
  if (!res.stdout.trim()) return null;
  const out = JSON.parse(res.stdout).hookSpecificOutput as {
    permissionDecision: string;
    permissionDecisionReason: string;
  };
  return { decision: out.permissionDecision, reason: out.permissionDecisionReason };
}

/** The user approves the commit stop at `sha` through the manager session: escalate, ask, the recording hook signs it. */
function userApproves(sha: string) {
  writeSession(MANAGER_SID, { session_name: MANAGER, session_name_role: "manager" });
  const esc = cli(
    ["approval-escalate", "--task", TASK, "--stop", "commit", "--commit", sha, "--reason", "user-approval"],
    false
  );
  expect(esc.status, esc.stdout + esc.stderr).toBe(0);
  const question = /^\s*(\[approval-escalation:[^\n]*)$/m.exec(esc.stdout)![1]!.trim();
  const rec = runScript([GATE], {
    input: JSON.stringify({
      cwd: root,
      session_id: MANAGER_SID,
      hook_event_name: "PostToolUse",
      tool_name: "AskUserQuestion",
      tool_input: { questions: [{ question }] },
      tool_response: { answers: { [question]: "Approve" } },
    }),
    encoding: "utf8",
    env: env(false),
  });
  expect(rec.stdout).toContain("RECORDED (approved)");
}

/** findApproval as the host reads it (a fresh view), whatever runtime runs this test. */
function hostFinds(sha: string) {
  const saved = process.env.MAESTRO_WORKER_RUNTIME;
  delete process.env.MAESTRO_WORKER_RUNTIME;
  try {
    return findApproval(approvals(), key(), sha);
  } finally {
    if (saved !== undefined) process.env.MAESTRO_WORKER_RUNTIME = saved;
  }
}

const check = (sha: string, docker = true) =>
  cli(["approval-check", "--task", TASK, "--stop", "commit", "--commit", sha], docker);

describe("p082: a stale container finds the newest approval record after a second commit's approval (386)", () => {
  it("approval-check approves the second commit, and the first no longer", () => {
    const { first, second } = secondApprovalOnStaleView();

    const r = check(second);
    expect(r.stdout, r.stderr).toMatch(/^APPROVED: /);
    expect(r.status).toBe(0);
    expect(check(first).stdout).toMatch(/^NOT APPROVED \(wrong-commit\)/);
  });

  it("approval-request at the second commit finds it settled, with no new request filed", () => {
    const { second } = secondApprovalOnStaleView();
    const before = inbox();

    const r = cli(["approval-request", "--task", TASK, "--stop", "commit", "--commit", second, "--from", WORKER]);

    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toMatch(/^APPROVED: /);
    expect(inbox()).toEqual(before);
  });

  it("the landing approval gate lets the worker's commit at the second commit through", () => {
    secondApprovalOnStaleView();
    expect(gateOnCommit()).toBeNull();
  });

  it("the landing gate still refuses a commit the newest record does not approve", () => {
    secondApprovalOnStaleView();
    commitIn(wt, "work.txt", "three\n");
    expect(gateOnCommit()?.decision).toBe("deny");
  });

  it("each write is a new numbered file and the older ones are pruned", () => {
    secondApprovalOnStaleView();
    const names = numbered(approvalRecordsFolder(approvals(), key()));
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/^000000000002-[0-9a-f]{40}\.json$/);
  });
});

describe("p082: --unreachable finds the newest pending escalation (386)", () => {
  const unreachable = (sha: string) =>
    cli(["approval-request", "--task", TASK, "--stop", "commit", "--commit", sha, "--from", WORKER, "--unreachable"]);

  it("after the stop is escalated again at a new commit, the stale legacy file does not hide it", () => {
    const esc = (sha: string) =>
      expect(escalateStop(approvals(), { ...key(), commit: sha, reason: "user-approval" }).ok).toBe(true);
    esc(wtHead());
    const legacy = path.join(escalationRecordsFolder(approvals(), key()) + ".json");
    const firstText = fs.readFileSync(legacy, "utf8");
    const second = commitIn(wt, "work.txt", "two\n");
    esc(second);
    fs.writeFileSync(legacy, firstText); // the container's stale view

    const r = unreachable(second);

    expect(r.stdout + r.stderr).not.toContain("has not escalated");
    expect(r.status, r.stdout + r.stderr).toBe(4);
  });

  it("a user answer that cleared the escalation leaves none pending, whatever the stale legacy file says", () => {
    const sha = wtHead();
    userApproves(sha);
    const folder = escalationRecordsFolder(approvals(), key());
    expect(numbered(folder)).toEqual([expect.stringMatching(/^\d{12}-tombstone$/)]);
    fs.writeFileSync(
      folder + ".json",
      JSON.stringify({ version: 1, ...key(), commit: sha, reason: "user-approval", ts: "2026-01-01T00:00:00Z" })
    );

    const r = unreachable(sha);

    expect(r.status).not.toBe(4);
    expect(r.stdout + r.stderr).toContain("has not escalated");
  });
});

describe("p082: signatures, older records and an older host (386)", () => {
  it("a user record is still verified: a changed newest file is NOT APPROVED (unsigned)", () => {
    const sha = wtHead();
    userApproves(sha);
    expect(check(sha).stdout).toMatch(/^APPROVED: /);
    const folder = approvalRecordsFolder(approvals(), key());
    const [name] = numbered(folder);
    const file = path.join(folder, name!);
    const rec = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
    fs.rmSync(file);
    fs.writeFileSync(file, JSON.stringify({ ...rec, ts: "2026-01-01T00:00:00.000Z" }));

    expect(check(sha).stdout).toMatch(/^NOT APPROVED \(unsigned\)/);
  });

  it("a stale view never acts on an older record: after the host drops the approval, the old content is not read", () => {
    const sha = wtHead();
    hostApproves(sha);
    const oldText = fs.readFileSync(approvalFile(approvals(), key()), "utf8");
    expect(escalateStop(approvals(), { ...key(), commit: sha, reason: "user-approval" }).ok).toBe(true);
    fs.writeFileSync(approvalFile(approvals(), key()), oldText); // the container still shows the dropped record

    const r = check(sha);
    expect(r.stdout).toMatch(/^NOT APPROVED \(missing\)/);
    expect(r.status).toBe(2);
  });

  it("a malformed newest file is NOT APPROVED, never a fall back to the older valid one", () => {
    const sha = wtHead();
    hostApproves(sha);
    fs.writeFileSync(path.join(approvalRecordsFolder(approvals(), key()), `000000000009-${sha}.json`), "{ not json");

    expect(check(sha).stdout).toMatch(/^NOT APPROVED \(malformed\)/);
  });

  it("two newest files with the same number are NOT APPROVED", () => {
    const sha = wtHead();
    hostApproves(sha);
    const folder = approvalRecordsFolder(approvals(), key());
    const [name] = numbered(folder);
    fs.writeFileSync(path.join(folder, `${name!.slice(0, 12)}-tombstone`), "");

    expect(check(sha).stdout).toMatch(/^NOT APPROVED \(malformed\)/);
  });

  it("a container whose host wrote only the legacy file (an older plugin) fails closed and names that case", () => {
    const sha = wtHead();
    hostApproves(sha);
    fs.rmSync(approvalRecordsFolder(approvals(), key()), { recursive: true }); // what an older host plugin leaves

    const r = check(sha);
    expect(r.status).toBe(2);
    expect(r.stdout).toMatch(/^NOT APPROVED \(older-host\)/);
    expect(r.stdout).toContain("update the host's Maestro plugin");
    expect(r.stdout).toContain("--resume");
    expect(gateOnCommit()?.decision).toBe("deny");
    // The host itself still reads a record written before 386 from the legacy file.
    expect(hostFinds(sha).ok).toBe(true);
  });

  it("on the host, a legacy file changed after the numbered write refuses", () => {
    const sha = wtHead();
    userApproves(sha);
    const legacy = approvalFile(approvals(), key());
    const rec = JSON.parse(fs.readFileSync(legacy, "utf8")) as Record<string, unknown>;
    fs.writeFileSync(legacy, JSON.stringify({ ...rec, note: "edited" }));

    expect(hostFinds(sha)).toMatchObject({ ok: false, code: "unsigned" });
  });
});

describe("386: review gaps: a numbered write that fails after the legacy write, and --unreachable on a malformed newest escalation", () => {
  it("a numbered write that throws still leaves the legacy file written (an older container reads it), and the error is not swallowed", () => {
    const sha = wtHead();
    // A plain file where the record folder should be: the numbered write throws after writeAtomic wrote the legacy file.
    const folderPath = approvalRecordsFolder(approvals(), key());
    fs.mkdirSync(path.dirname(folderPath), { recursive: true });
    fs.writeFileSync(folderPath, "blocked");

    expect(() =>
      approveStop(approvals(), { ...key(), commit: sha, decision: "approved", facts: { suite: "green" } })
    ).toThrow();

    const legacy = JSON.parse(fs.readFileSync(approvalFile(approvals(), key()), "utf8"));
    expect(legacy.commit).toBe(sha);
    expect(legacy.decision).toBe("approved");
  });

  it("--unreachable with a malformed newest escalation file is not a pending escalation: the worker is told to send the request again", () => {
    const sha = wtHead();
    expect(escalateStop(approvals(), { ...key(), commit: sha, reason: "user-approval" }).ok).toBe(true);
    const folder = escalationRecordsFolder(approvals(), key());
    const newest = numbered(folder).sort().at(-1)!;
    fs.writeFileSync(path.join(folder, newest), "{not json");

    const r = cli([
      "approval-request",
      "--task",
      TASK,
      "--stop",
      "commit",
      "--commit",
      sha,
      "--from",
      WORKER,
      "--unreachable",
    ]);

    expect(r.status).not.toBe(4);
    expect(r.stdout + r.stderr).toContain("Send the request again");
  });
});

describe("386: --unreachable on an older host's legacy escalation file (review round 2)", () => {
  const unreachable = (sha: string, docker: boolean) =>
    cli(
      ["approval-request", "--task", TASK, "--stop", "commit", "--commit", sha, "--from", WORKER, "--unreachable"],
      docker
    );

  /** An escalation an older host plugin wrote: the legacy file only, no numbered escalation folder. */
  function olderHostEscalation(sha: string) {
    expect(escalateStop(approvals(), { ...key(), commit: sha, reason: "user-approval" }).ok).toBe(true);
    fs.rmSync(escalationRecordsFolder(approvals(), key()), { recursive: true, force: true });
    expect(fs.existsSync(escalationRecordsFolder(approvals(), key()) + ".json")).toBe(true);
  }

  it("a container whose host wrote only the legacy escalation gets the older-host text and writes nothing", () => {
    const sha = wtHead();
    olderHostEscalation(sha);
    const stateBefore = fs.readFileSync(stateFile(), "utf8");

    const r = unreachable(sha, true);

    expect(r.status).not.toBe(4);
    expect(r.stdout + r.stderr).toContain(OLDER_HOST_REASON);
    expect(r.stdout + r.stderr).toContain("escalate this stop again");
    expect(r.stdout + r.stderr).toContain("--resume");
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(stateBefore);
    expect(fs.existsSync(escalationRecordsFolder(approvals(), key()))).toBe(false);
  });

  it("control: the same files on a host read the legacy escalation, with no older-host text", () => {
    const sha = wtHead();
    olderHostEscalation(sha);

    const r = unreachable(sha, false);

    expect(r.stdout + r.stderr).not.toContain(OLDER_HOST_REASON);
    expect(r.status, r.stdout + r.stderr).toBe(4);
  });
});
