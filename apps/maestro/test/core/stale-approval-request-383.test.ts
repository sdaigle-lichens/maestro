// `383`: a Docker worker's approval request no longer refuses as out of date after the manager records a
// verdict or an answer on the host. The stale view is built the way the 191 and 221 tests build it: the host
// replaced state.json by rename (its stamp moved on) while the container still shows the old content.
// approval-request runs through the real epic CLI and its committed bundle, with MAESTRO_WORKER_RUNTIME=docker.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import {
  addWorker,
  createEpic,
  markManagerUnreachable,
  recordAnswer,
  recordReviewVerdict,
  reportCommandFor,
  writeQuestion,
  writeReviewRequest,
} from "../../src/core/epics.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { pinnedEnv } from "../helpers/env.js";
import { hookProofEnv } from "../helpers/hook-proof.js";
import { runScript } from "../helpers/run-script.js";

const STATUS_CLI = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-task-status.cjs");

const CLI = path.resolve(__dirname, "../../../../plugins/maestro/scripts/maestro-epic.cjs");

const TASK = "383-stale.md";
const EPIC = "e383";
const MANAGER = "maestro-mgr-383";
const WORKER = "w-383";
const STALE = "out of date in this container";

let tmp: string;
let root: string;
let commit: string;

const epicDir = () => path.join(root, ".claude", "epics", EPIC);
const stateFile = () => path.join(epicDir(), "state.json");
const inbox = () => fs.readdirSync(path.join(epicDir(), "inbox"));

function env(docker: boolean) {
  const out = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals") });
  out.CLAUDE_PROJECT_DIR = root;
  if (docker) Object.assign(out, { MAESTRO_WORKER_RUNTIME: "docker", ...hookProofEnv(root) });
  return out;
}

const git = (...args: string[]) =>
  spawnSync("git", ["-C", root, ...args], { encoding: "utf8", env: env(false) }).stdout.trim();

const cli = (args: string[]) => runScript([CLI, ...args], { cwd: root, encoding: "utf8", env: env(true) });

/** The worker's commit-stop request, as a Docker worker runs it. */
const requestCommit = () =>
  cli(["approval-request", "--task", TASK, "--stop", "commit", "--commit", commit, "--from", WORKER]);

/** The host records a review verdict (the manager's review-verdict), by rename and with its stamp. */
function hostRecordsVerdict() {
  const review = path.join(".claude", "maestro-tasks", "383-stale.review.md");
  fs.writeFileSync(path.join(root, review), "summary\n");
  writeReviewRequest(root, TASK, review, WORKER);
  return () => recordReviewVerdict(root, TASK, "on-track", MANAGER);
}

/** The host records the answer to the worker's question (the manager's answer). */
function hostRecordsAnswer() {
  const q = path.join(root, ".claude", "maestro-tasks", "383-stale.question.md");
  fs.writeFileSync(q, "Which option?\n");
  writeQuestion(root, TASK, q, WORKER);
  return () => recordAnswer(root, TASK, "Option A", { by: MANAGER });
}

/**
 * Runs `setup` (worker-side history the container saw), snapshots state.json, runs the host's write, then
 * puts the snapshot back: the container's view is now older than the host's stamp says. Returns the
 * snapshot, which is what the container shows.
 */
function staleAfter(hostWrite: () => unknown): string {
  const seen = fs.readFileSync(stateFile(), "utf8");
  hostWrite();
  expect(fs.readFileSync(stateFile(), "utf8")).not.toBe(seen);
  fs.writeFileSync(stateFile(), seen); // the container still shows the old content
  return seen;
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-383-stale-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(root, { recursive: true });
  spawnSync("git", ["init", "-q", "-b", "main", root], { env: env(false) });
  fs.writeFileSync(path.join(root, "README.md"), "# proj\n");
  git("add", "README.md");
  git("commit", "-q", "-m", "init");
  git("worktree", "add", "-q", "-b", "task-383", `${root}-task-383`);
  commit = git("-C", `${root}-task-383`, "rev-parse", "HEAD");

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

describe("approval-request at the commit stop with a stale epic-state view (383)", () => {
  it.each([
    ["a review verdict", hostRecordsVerdict],
    ["a question answer", hostRecordsAnswer],
  ])("after the manager records %s on the host, the request is filed and state.json is untouched", (_, prepare) => {
    const seen = staleAfter(prepare());
    const before = inbox();

    const r = requestCommit();

    expect(r.stdout + r.stderr).not.toContain(STALE);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/approval request \S+ saved/);
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(seen); // the host's newer file is never overwritten
    expect(inbox().filter((n) => !before.includes(n))).toHaveLength(1);
  });

  it("a stale view that shows an unreachable entry leaves it, and the request still goes to the manager", () => {
    markManagerUnreachable(root, EPIC, TASK); // a send that failed earlier, seen by the container
    const seen = staleAfter(hostRecordsVerdict());

    const r = requestCommit();

    expect(r.stdout + r.stderr).not.toContain(STALE);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/approval request \S+ saved/);
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(seen);
  });

  it("a stale view that shows the manager's escalation as unreachable falls back to the user, naming why", () => {
    markManagerUnreachable(root, EPIC, TASK, true); // 219: the user's answer to the escalation could not be recorded
    const seen = staleAfter(hostRecordsVerdict());

    const r = requestCommit();

    expect(r.stdout + r.stderr).not.toContain(STALE);
    expect(r.status).toBe(4);
    expect(r.stdout).toMatch(/^FALLBACK: /);
    expect(r.stdout).toContain("older than the host's");
    expect(r.stdout).not.toContain("approvals_in_manager is off");
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(seen);
  });

  it("a fresh view still clears the unreachable entry (194)", () => {
    markManagerUnreachable(root, EPIC, TASK, true);

    const r = requestCommit();

    expect(r.status).toBe(0);
    const state = JSON.parse(fs.readFileSync(stateFile(), "utf8")) as { unreachable?: Record<string, unknown> };
    expect(state.unreachable?.[TASK]).toBeUndefined();
  });

  it("a stale view still refuses where 191 requires it: show prints no old state", () => {
    staleAfter(hostRecordsVerdict());

    const r = cli(["show", EPIC]);

    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toContain(STALE);
  });
});

describe("the done step's report command with a stale epic-state view (383)", () => {
  it("still names the epic's manager after a host write", () => {
    staleAfter(hostRecordsVerdict());
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "docker");

    const line = reportCommandFor(root, TASK, WORKER);

    expect(line).toContain(MANAGER);
  });
});

describe("approval-request on a stale view with an entry that approvals_in_manager settles in the user's pane (383)", () => {
  it("falls back to the user, naming the stale view, and leaves state.json untouched", () => {
    // approvals_in_manager on, manager_approval off: the route is ask-here, so the user answers in this pane.
    addWorker(root, EPIC, "w-383-ask", TASK, undefined, {
      runtime: "docker",
      manager_approval: false,
      approvals_in_manager: true,
    });
    markManagerUnreachable(root, EPIC, TASK); // a non-escalated failed send, seen by the container
    const seen = staleAfter(hostRecordsVerdict());

    const r = cli(["approval-request", "--task", TASK, "--stop", "commit", "--commit", commit, "--from", "w-383-ask"]);

    expect(r.status).toBe(4);
    expect(r.stdout).toMatch(/^FALLBACK: /);
    expect(r.stdout).toContain("older than the host's");
    expect(r.stdout + r.stderr).not.toContain(STALE);
    expect(r.stdout).not.toContain("approvals_in_manager is off");
    expect(fs.readFileSync(stateFile(), "utf8")).toBe(seen);
  });
});

describe("the done step through the real CLI with a stale view (383)", () => {
  it("prints the epic report command naming the manager, and is not refused", () => {
    staleAfter(hostRecordsVerdict());
    const res = runScript([STATUS_CLI, "done", TASK], {
      cwd: root,
      encoding: "utf8",
      env: env(true),
    });
    const out = res.stdout + res.stderr;

    expect(out).not.toContain(STALE);
    expect(out).toContain(MANAGER);
  });
});
