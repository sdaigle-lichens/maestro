// `235` through the REAL installed commands: maestro-epic.cjs (manage-task, ready, show, reports, ack,
// report, review-request, boundary, note, create, link, set-manager, add-worker) spawned against a temp
// project exactly as a session would run them. Same harness rules as epics-cli.test.ts: HOME pinned,
// CLAUDE_CODE_SESSION_ID always set or deleted, never inherited.

import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { installRuntime, findUpPluginRoot } from "../../src/core/install.js";
import { writeConfig, readConfig } from "../../src/core/config.js";
import { approvalRouteForTask, epicOfTask, scopeOfTask } from "../../src/core/epics.js";
import { defaultish } from "./fixtures/configs.js";
import { runScript } from "../helpers/run-script.js";
import { checkWorktreeWrite, MAIN_CHECKOUT_SHARED_DIRS } from "../../src/core/worktree-write-guard.js";
import { SHARED_WRITABLE_DIRS, isMarketplaceExcluded } from "../../src/core/worker-runtime.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = findUpPluginRoot(here)!;
const SESSION_A = "sess-aaa-111";
const SESSION_B = "sess-bbb-222";
const TASK = "001-lone.md";

let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-235-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

// One real install per file, copied into each test.
let templateDir = "";
let template = "";
beforeAll(async () => {
  templateDir = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-235-template-"));
  const root = path.join(templateDir, "p");
  fs.mkdirSync(root, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: root });
  writeConfig(root, defaultish);
  await installRuntime(
    root,
    PLUGIN_ROOT,
    path.join(templateDir, "report-defaults.sqlite"),
    path.join(templateDir, "project-tags.sqlite"),
    path.join(templateDir, "handoff-defaults.sqlite")
  );
  template = root;
});
afterAll(() => {
  fs.rmSync(templateDir, { recursive: true, force: true });
});

async function installed(): Promise<string> {
  const root = path.join(tmp, "p");
  fs.cpSync(template, root, { recursive: true });
  return root;
}

function env(root: string, sessionId: string | null): NodeJS.ProcessEnv {
  const e: NodeJS.ProcessEnv = { ...process.env, CLAUDE_PROJECT_DIR: root, HOME: tmp };
  delete e.MAESTRO_WORKER_RUNTIME;
  if (sessionId === null) delete e.CLAUDE_CODE_SESSION_ID;
  else e.CLAUDE_CODE_SESSION_ID = sessionId;
  return e;
}

function epicAs(root: string, args: string[], session: string | null = SESSION_A, input = "") {
  const res = runScript([path.join(root, ".claude", "scripts", "maestro-epic.cjs"), ...args], {
    encoding: "utf8",
    env: env(root, session),
    input,
  });
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
}
const epic = (root: string, args: string[], input?: string) => epicAs(root, args, SESSION_A, input);

const tasksDir = (root: string) => path.join(root, ".claude", "maestro-tasks");
const statusJson = (root: string) => JSON.parse(fs.readFileSync(path.join(tasksDir(root), "status.json"), "utf8"));
const scopeState = (root: string, n: string) =>
  JSON.parse(fs.readFileSync(path.join(root, ".claude", "managed-tasks", n, "state.json"), "utf8"));

function writeTask(root: string, filename: string, title: string) {
  fs.mkdirSync(tasksDir(root), { recursive: true });
  fs.writeFileSync(path.join(tasksDir(root), filename), `# ${title}\n\n## Blocked by\n\nNone\n`);
}

async function withTask(...names: string[]): Promise<string> {
  const root = await installed();
  for (const n of names) writeTask(root, n, n);
  expect(
    runScript([path.join(root, ".claude", "scripts", "maestro-task-status.cjs"), "sync"], {
      encoding: "utf8",
      env: env(root, SESSION_A),
    }).status
  ).toBe(0);
  return root;
}

/** A session that is live now: a fresh log, the way a running Claude session keeps one. */
function liveSession(root: string, id: string, name: string | null) {
  const dir = path.join(root, ".claude", "maestro_sessions", id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "log.jsonl"), '{"kind":"tool_call"}\n');
  if (name)
    fs.writeFileSync(
      path.join(dir, "session.json"),
      JSON.stringify({ session_name: name, session_name_role: "manager" })
    );
}
function endSession(root: string, id: string) {
  fs.rmSync(path.join(root, ".claude", "maestro_sessions", id), { recursive: true, force: true });
}

describe("manage-task on a lone task (235)", () => {
  it("opens a task scope with no folder under .claude/epics and the task's epic field unchanged", async () => {
    const root = await withTask(TASK);
    const r = epic(root, ["manage-task", "1", "mgr"]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('opened task scope "task:001" for 001-lone.md');
    expect(fs.existsSync(path.join(root, ".claude", "epics"))).toBe(false);
    expect(statusJson(root)[TASK].epic ?? "").toBe("");
    const st = scopeState(root, "001");
    expect(st.task).toBe(TASK);
    expect(st.manager.name).toBe("mgr");
    expect(st.manager.session_id).toBe(SESSION_A);
  });

  it("accepts the task by file name as well as by number, and a second call resumes it", async () => {
    const root = await withTask(TASK);
    expect(epic(root, ["manage-task", TASK, "mgr"]).stdout).toContain("opened task scope");
    const again = epic(root, ["manage-task", "1", "boss"], "");
    expect(again.code, again.stderr).toBe(0);
    expect(again.stdout).toContain("resumed task scope");
    expect(scopeState(root, "001").manager.name).toBe("boss");
    expect(scopeState(root, "001").manager.session_id).toBe(SESSION_A);
  });

  it("refuses a task that belongs to an epic, naming the epic and its manager, and writes nothing", async () => {
    const root = await withTask(TASK);
    expect(epic(root, ["create", "e1", "--manager", "lead"]).code).toBe(0);
    expect(epic(root, ["link", "e1", TASK]).code).toBe(0);
    const r = epic(root, ["manage-task", "1", "mgr"]);
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain('belongs to epic "e1"');
    expect(r.stderr).toContain('"lead"');
    expect(fs.existsSync(path.join(root, ".claude", "managed-tasks", "001"))).toBe(false);
  });

  it("refuses a task number that matches no task, and an ambiguous one", async () => {
    const root = await withTask(TASK, "001-other.md");
    expect(epic(root, ["manage-task", "9", "mgr"]).code).not.toBe(0);
    const amb = epic(root, ["manage-task", "1", "mgr"]);
    expect(amb.code).not.toBe(0);
    expect(amb.stderr).toContain("ambiguous");
  });
});

describe("task:<NNN> as a manager scope (235)", () => {
  it("a non-canonical number names the same task scope: task:1 and task:000001 are task:001", async () => {
    const root = await withTask(TASK);
    expect(epic(root, ["manage-task", "1", "mgr"]).code).toBe(0);
    for (const alias of ["task:1", "task:01", "task:000001"]) {
      const r = epic(root, ["ready", alias, "--json"]);
      expect(r.code, `${alias}: ${r.stderr}`).toBe(0);
      expect(
        JSON.parse(r.stdout).ready.map((x: { filename: string }) => x.filename),
        alias
      ).toEqual([TASK]);
    }
  });

  it("a padded number of a task scope opened under its file's own prefix names it: task:0235 and task:000235 are task:235", async () => {
    const root = await withTask("235-lone.md");
    const open = epic(root, ["manage-task", "235", "mgr"]);
    expect(open.code, open.stderr).toBe(0);
    expect(open.stdout).toContain('opened task scope "task:235"');
    for (const alias of ["task:0235", "task:000235"]) {
      const r = epic(root, ["ready", alias, "--json"]);
      expect(r.code, `${alias}: ${r.stderr}`).toBe(0);
      expect(
        JSON.parse(r.stdout).ready.map((x: { filename: string }) => x.filename),
        alias
      ).toEqual(["235-lone.md"]);
      const set = epic(root, ["set-manager", alias, "mgr2"]);
      expect(set.code, `${alias}: ${set.stderr}`).toBe(0);
    }
    expect(scopeState(root, "235").manager.name).toBe("mgr2");
    expect(fs.existsSync(path.join(root, ".claude", "managed-tasks", "0235"))).toBe(false);
  });

  it("an alias of a number with no open scope is still refused", async () => {
    const root = await withTask(TASK);
    expect(epic(root, ["manage-task", "1", "mgr"]).code).toBe(0);
    for (const bad of ["task:9", "task:09", "task:0009", "task:235", "task:0235"]) {
      const r = epic(root, ["ready", bad, "--json"]);
      expect(r.code, bad).not.toBe(0);
      expect(r.stderr, bad).toContain(`no epic "${bad}"`);
    }
    expect(fs.existsSync(path.join(root, ".claude", "managed-tasks", "009"))).toBe(false);
    expect(fs.existsSync(path.join(root, ".claude", "managed-tasks", "235"))).toBe(false);
  });

  it("ready, show and reports accept task:<NNN> wherever an epic slug is taken", async () => {
    const root = await withTask(TASK);
    expect(epic(root, ["manage-task", "1", "mgr"]).code).toBe(0);
    const ready = epic(root, ["ready", "task:001", "--json"]);
    expect(ready.code, ready.stderr).toBe(0);
    expect(JSON.parse(ready.stdout).ready.map((t: { filename: string }) => t.filename)).toEqual([TASK]);
    expect(epic(root, ["show", "task:001"]).code).toBe(0);
    expect(epic(root, ["reports", "task:001"]).code).toBe(0);
    expect(epic(root, ["set-manager", "task:001", "mgr2"]).code).toBe(0);
    expect(scopeState(root, "001").manager.name).toBe("mgr2");
  });

  it("create refuses a task scope, and the grammar's rejected forms are refused as slugs", async () => {
    const root = await withTask(TASK);
    const scope = epic(root, ["create", "task:001"]);
    expect(scope.code).not.toBe(0);
    expect(scope.stderr).toContain("is a task scope, not an epic");
    for (const bad of ["task:", "task:abc", "task:1234567", "Task:1", "task: 1"]) {
      expect(epic(root, ["create", bad]).code, bad).not.toBe(0);
    }
    expect(fs.existsSync(path.join(root, ".claude", "epics"))).toBe(false);
  });

  it("note refuses a task scope on either side, and nothing is written", async () => {
    const root = await withTask(TASK);
    expect(epic(root, ["manage-task", "1", "mgr"]).code).toBe(0);
    expect(epic(root, ["create", "e1"]).code).toBe(0);
    const to = epic(root, ["note", "task:001", "--from-epic", "e1", "--file", "-"], "hi");
    expect(to.code).not.toBe(0);
    const from = epic(root, ["note", "e1", "--from-epic", "task:001", "--file", "-"], "hi");
    expect(from.code).not.toBe(0);
    const inboxDir = path.join(root, ".claude", "epics", "e1", "inbox");
    expect(fs.existsSync(inboxDir) ? fs.readdirSync(inboxDir) : []).toEqual([]);
  });

  it("boundary task:<NNN> start and end report no boundaries and write no EPIC.md", async () => {
    const root = await withTask(TASK);
    expect(epic(root, ["manage-task", "1", "mgr"]).code).toBe(0);
    for (const phase of ["start", "end"]) {
      const r = epic(root, ["boundary", "task:001", phase]);
      expect(r.code, r.stderr).toBe(0);
      expect(r.stdout).toContain("a task scope has no boundaries");
    }
    expect(fs.existsSync(path.join(root, ".claude", "epics"))).toBe(false);
  });

  it("ready lists only its one task, and the cap is always 1 even when --cap asks for more", async () => {
    const root = await withTask(TASK, "002-free.md");
    expect(epic(root, ["manage-task", "1", "mgr"]).code).toBe(0);
    const view = JSON.parse(epic(root, ["ready", "task:001", "--cap", "3", "--json"]).stdout);
    expect(view.cap).toBe(1);
    expect(view.ready.map((t: { filename: string }) => t.filename)).toEqual([TASK]);
    expect(view.ready.map((t: { filename: string }) => t.filename)).not.toContain("002-free.md");
  });
});

describe("a worker of a lone task reaches its task scope's manager (235)", () => {
  it("report, review-request and reports resolve to the task scope", async () => {
    const root = await withTask(TASK);
    liveSession(root, SESSION_A, "mgr");
    expect(epic(root, ["manage-task", "1", "mgr"]).code).toBe(0);
    expect(epic(root, ["add-worker", "task:001", "w1", "--task", TASK]).code, "add-worker").toBe(0);

    expect(epicOfTask(root, TASK)).toBe("task:001");
    expect(scopeOfTask(root, TASK)).toBe("task:001");

    const rep = epicAs(root, ["report", "--task", TASK, "--file", "-", "--from", "w1"], SESSION_B, "progress note");
    expect(rep.code, rep.stderr).toBe(0);
    expect(rep.stdout).toContain("written to");
    const rv = path.join(tasksDir(root), "001-lone.review.md");
    fs.writeFileSync(rv, "summary for review");
    const req = epicAs(root, ["review-request", "--task", TASK, "--file", rv, "--from", "w1"], SESSION_B);
    expect(req.code, req.stderr).toBe(0);
    expect(req.stdout).toContain('epic "task:001"');

    const inbox = epic(root, ["reports", "task:001"]);
    expect(inbox.code).toBe(0);
    expect(inbox.stdout).not.toContain("no unacknowledged");
    expect(inbox.stdout).toContain("001-lone.md");
  });

  it("the approval route of the lone task settles at its task scope's manager", async () => {
    const root = await withTask(TASK);
    expect(epic(root, ["manage-task", "1", "mgr"]).code).toBe(0);
    expect(epic(root, ["add-worker", "task:001", "w1", "--task", TASK]).code).toBe(0);
    const cfg = readConfig(root)!;
    const route = approvalRouteForTask(root, TASK, cfg, false);
    expect(JSON.stringify(route)).toContain("task:001");
    expect(JSON.stringify(route)).toContain("mgr");
  });
});

describe("link to an epic while the task scope is managed (235)", () => {
  it("refuses while its manager is live with no worker, or an unfinished worker; allows a finished worker", async () => {
    const root = await withTask(TASK);
    liveSession(root, SESSION_A, "mgr");
    expect(epic(root, ["manage-task", "1", "mgr"]).code).toBe(0);
    expect(epic(root, ["create", "e1"]).code).toBe(0);

    const noWorker = epic(root, ["link", "e1", TASK]);
    expect(noWorker.code).not.toBe(0);
    expect(noWorker.stderr).toContain("live manager");
    expect(statusJson(root)[TASK].epic ?? "").toBe("");

    expect(epic(root, ["add-worker", "task:001", "w1", "--task", TASK]).code).toBe(0);
    const unfinished = epic(root, ["link", "e1", TASK]);
    expect(unfinished.code).not.toBe(0);
    expect(unfinished.stderr).toContain("live manager");

    const statePath = path.join(root, ".claude", "managed-tasks", "001", "state.json");
    const st = JSON.parse(fs.readFileSync(statePath, "utf8"));
    st.workers[0].finished_at = "2026-12-01T00:00:00.000Z";
    fs.writeFileSync(statePath, JSON.stringify(st, null, 2));
    const done = epic(root, ["link", "e1", TASK]);
    expect(done.code, done.stderr).toBe(0);
    expect(statusJson(root)[TASK].epic).toBe("e1");
  });

  it("allows the link once the manager is not live", async () => {
    const root = await withTask(TASK);
    liveSession(root, SESSION_A, "mgr");
    expect(epic(root, ["manage-task", "1", "mgr"]).code).toBe(0);
    expect(epic(root, ["create", "e1"]).code).toBe(0);
    expect(epic(root, ["link", "e1", TASK]).code).not.toBe(0);
    endSession(root, SESSION_A);
    const r = epic(root, ["link", "e1", TASK]);
    expect(r.code, r.stderr).toBe(0);
    expect(statusJson(root)[TASK].epic).toBe("e1");
  });
});

describe("a lone task's managed folder gets no more write than an epic's (235)", () => {
  const mainRoot = path.join(os.tmpdir(), "maestro-235-main");
  const wt = path.join(os.tmpdir(), "maestro-235-wt");
  const session = { path: wt, main_root: mainRoot };
  const writeTo = (rel: string) =>
    checkWorktreeWrite({
      cwd: wt,
      toolName: "Write",
      toolInput: { file_path: path.join(mainRoot, rel) },
      worktree: session,
      channelScope: null,
    }).allow;

  it("the mount list gives .claude/managed-tasks the same whole-folder writable mount as .claude/epics", () => {
    const epics = SHARED_WRITABLE_DIRS.indexOf(".claude/epics");
    const tasks = SHARED_WRITABLE_DIRS.indexOf(".claude/managed-tasks");
    expect(epics).toBeGreaterThanOrEqual(0);
    expect(tasks).toBeGreaterThanOrEqual(0);
    expect(SHARED_WRITABLE_DIRS.filter((d) => d === ".claude/managed-tasks")).toHaveLength(1);
    expect(MAIN_CHECKOUT_SHARED_DIRS).toContain("epics");
    expect(MAIN_CHECKOUT_SHARED_DIRS).toContain("managed-tasks");
  });

  it("the worktree write guard decides a write under managed-tasks exactly as under epics", () => {
    for (const [epicRel, taskRel] of [
      [".claude/epics/e1/state.json", ".claude/managed-tasks/001/state.json"],
      [".claude/epics/e1/inbox/x.json", ".claude/managed-tasks/001/inbox/x.json"],
      [".claude/epics/e1/EPIC.md", ".claude/managed-tasks/001/EPIC.md"],
    ]) {
      expect(writeTo(taskRel), taskRel).toBe(writeTo(epicRel));
    }
    expect(writeTo(".claude/managed-tasks/001/state.json")).toBe(true);
  });

  it("the marketplace copy leaves managed-tasks out exactly as it leaves epics out", () => {
    expect(isMarketplaceExcluded(".claude/epics/e1/state.json")).toBe(true);
    expect(isMarketplaceExcluded(".claude/managed-tasks/001/state.json")).toBe(true);
  });

  it("a write to a sibling of the shared folders is refused the same way for both managed-tasks and epics", () => {
    expect(writeTo(".claude/managed-tasks-old/x.json")).toBe(writeTo(".claude/epics-old/x.json"));
  });
});
