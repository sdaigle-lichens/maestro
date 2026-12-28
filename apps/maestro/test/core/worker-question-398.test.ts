// `398`: a covered Docker worker's questions reach its manager before the task is claimed. The task comes from the
// launcher's MAESTRO_WORKER_BRANCH (task-NNN), never from git; coverage is questionsGoToManager's. The REAL plugin
// scripts run as child processes against throwaway projects: the worker-question hook (the three pre-claim states,
// filed once, the workers it leaves alone, a refused config) and the Step 1 line (the covered note, and today's line
// byte for byte for everyone else). The last block answers a pre-claim question on the host and shows the container
// worker claims, records its task and makes its worktree with no relaunch.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { addWorker, createEpic, recordAnswer, type WorkerLaunchSettings } from "../../src/core/epics.js";
import { installRuntime } from "../../src/core/install.js";
import { writeConfig } from "../../src/core/config.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { stampSharedFiles } from "../../src/core/shared-stamp.js";
import { setTaskEpic } from "../../src/core/tasks.js";
import { workerCoverage, workerTaskFromBranch } from "../../src/core/worker-coverage.js";
import { step1ManagerQuestionNote } from "../../src/core/worker-question-gate.js";
import { escalationMarker } from "../../src/core/manager-approval.js";
import { defaultish } from "./fixtures/configs.js";
import { pinnedEnv } from "../helpers/env.js";
import { hookProofEnv } from "../helpers/hook-proof.js";
import { runScript } from "../helpers/run-script.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(here, "../../../../plugins/maestro");
const HOOK = path.join(PLUGIN_ROOT, "scripts/maestro-worker-question-gate.js");
const STEP1 = path.join(PLUGIN_ROOT, "scripts/maestro-step1-gates.cjs");
const SID = "sess-398-preclaim";
const TASK = "398-preclaim.md";
const BRANCH = "task-398";
const BODY = "# preclaim\n\n## Acceptance criteria\n\n- it works\n";
const PLAIN = {
  questions: [{ question: "Proceed with the confidence check's plan?", options: [{ label: "Yes" }, { label: "No" }] }],
};
const DOCKER: WorkerLaunchSettings = { runtime: "docker", manager_approval: true, approvals_in_manager: false };
const CONTAINER = { MAESTRO_WORKER_RUNTIME: "docker", MAESTRO_WORKER_BRANCH: BRANCH };

vi.setConfig({ testTimeout: 30_000 });

let tmp: string;
let root: string;

const tasksDir = () => path.join(root, ".claude", "maestro-tasks");

/** TASK in epic e1 with manager boss, its Docker worker recorded (or not), and no session state yet. */
function setup(opts: { worker?: WorkerLaunchSettings | null; epic?: boolean; config?: object } = {}) {
  fs.mkdirSync(tasksDir(), { recursive: true });
  fs.writeFileSync(path.join(tasksDir(), TASK), BODY);
  if (opts.config) fs.writeFileSync(path.join(root, ".claude", "maestro.json"), JSON.stringify(opts.config));
  if (opts.epic === false) return;
  createEpic(root, "e1", { manager: "boss" });
  setTaskEpic(root, [TASK], "e1");
  if (opts.worker !== null) addWorker(root, "e1", "w-box", TASK, undefined, opts.worker ?? DOCKER);
}

function writeState(state: object) {
  const sess = sessionPathsFor(path.join(root, ".claude"), SID)!;
  fs.mkdirSync(sess.dir, { recursive: true });
  fs.writeFileSync(sess.state, JSON.stringify(state));
}

function hook(env: Record<string, string> = CONTAINER, toolInput: unknown = PLAIN, script = HOOK) {
  const r = runScript([script], {
    input: JSON.stringify({
      cwd: root,
      session_id: SID,
      hook_event_name: "PreToolUse",
      tool_name: "AskUserQuestion",
      tool_input: toolInput,
    }),
    encoding: "utf8",
    env: pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: SID, ...env }),
  });
  expect(r.status).toBe(0);
  return r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput : null;
}

/** The question files in the epic's inbox. */
function filedQuestions(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
      if (e.isDirectory()) walk(path.join(dir, e.name));
      else if (/^q\d+-/.test(e.name)) out.push(e.name);
    }
  };
  walk(path.join(root, ".claude", "epics"));
  return out;
}

/** `406`: a container run carries the proof that hooks run there; without it the line is the stop-and-report one. */
function step1(env: Record<string, string>, args: string[] = []) {
  const r = runScript([STEP1, ...args], {
    encoding: "utf8",
    env: pinnedEnv(tmp, {
      CLAUDE_PROJECT_DIR: root,
      ...(env.MAESTRO_WORKER_RUNTIME ? hookProofEnv(root) : {}),
      ...env,
    }),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

function expectContract(res: { code: number; stdout: string; stderr: string }) {
  expect(res.code).toBe(0);
  expect(res.stderr).toBe("");
  expect(res.stdout.endsWith("\n")).toBe(true);
  expect(res.stdout.trimEnd().split("\n")).toHaveLength(1);
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-398-")));
  root = path.join(tmp, "proj");
  fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("the worker's task from MAESTRO_WORKER_BRANCH (398)", () => {
  it("is the one NNN-*.md task file; review files are not tasks", () => {
    setup({ epic: false });
    fs.writeFileSync(path.join(tasksDir(), "398-preclaim.review.md"), "review");
    fs.writeFileSync(path.join(tasksDir(), "3980-other.md"), BODY);
    expect(workerTaskFromBranch(root, { MAESTRO_WORKER_BRANCH: BRANCH })).toBe(TASK);
  });

  it("comes from the branch variable, never from the git branch the worker has checked out", () => {
    setup({ epic: false });
    execFileSync("git", ["init", "-q", "-b", "task-399"], { cwd: root });
    expect(workerTaskFromBranch(root, { MAESTRO_WORKER_BRANCH: BRANCH })).toBe(TASK);
    expect(workerTaskFromBranch(root, { MAESTRO_WORKER_BRANCH: "task-399" })).toBeNull();
  });

  it("is not established with no variable, another shape, no match or several matches", () => {
    setup({ epic: false });
    expect(workerTaskFromBranch(root, {})).toBeNull();
    expect(workerTaskFromBranch(root, { MAESTRO_WORKER_BRANCH: "main" })).toBeNull();
    expect(workerTaskFromBranch(root, { MAESTRO_WORKER_BRANCH: "task-399" })).toBeNull();
    fs.writeFileSync(path.join(tasksDir(), "398-twin.md"), BODY);
    expect(workerTaskFromBranch(root, { MAESTRO_WORKER_BRANCH: BRANCH })).toBeNull();
  });

  it("coverage: host on the host, unknown with no task, refused when the trusted config is refused", () => {
    setup({ epic: false });
    expect(workerCoverage(root, { MAESTRO_WORKER_BRANCH: BRANCH })).toEqual({ kind: "host" });
    expect(workerCoverage(root, { MAESTRO_WORKER_RUNTIME: "docker" })).toEqual({ kind: "unknown" });
    fs.writeFileSync(path.join(root, ".git"), `gitdir: ${path.join(tmp, "nowhere", ".git")}\n`);
    const c = workerCoverage(root, CONTAINER);
    expect(c.kind).toBe("refused");
    expect(c.kind === "refused" && c.task).toBe(TASK);
  });
});

describe("a covered Docker worker's question before the claim (398)", () => {
  const states: [string, object | null][] = [
    ["no session found", null],
    ["an empty session state", {}],
    ["a workflow recorded with no task", { workflow: "default" }],
  ];

  it.each(states)("%s: refused and filed once for the manager", (_label, state) => {
    setup();
    if (state) writeState(state);
    const first = hook();
    expect(first?.permissionDecision).toBe("deny");
    expect(first?.permissionDecisionReason).toContain("already filed for the manager as q001");
    expect(first?.permissionDecisionReason).toContain(`answer-check --task ${TASK} --id q001`);
    const again = hook();
    expect(again?.permissionDecisionReason).toContain("q001");
    expect(again?.permissionDecisionReason).not.toContain("q002");
    expect(filedQuestions()).toHaveLength(1);
  });

  it("a refused config denies before anything is filed", () => {
    setup();
    fs.writeFileSync(path.join(root, ".git"), `gitdir: ${path.join(tmp, "nowhere", ".git")}\n`);
    const out = hook();
    expect(out?.permissionDecision).toBe("deny");
    expect(out?.permissionDecisionReason).toMatch(/^Maestro: /);
    expect(filedQuestions()).toHaveLength(0);
  });
});

describe("the pre-claim questions the hook leaves alone (398)", () => {
  it("a covered worker's review stop, commit, merge or marked escalation before the claim is still allowed", () => {
    setup();
    writeState({ plan: { steps: [{ label: "human review", status: "pending" }] } });
    expect(hook()).toBeNull();
    writeState({});
    const commit = {
      questions: [{ question: "Commit with this message?", options: [{ label: "Yes" }, { label: "No" }] }],
    };
    const merge = {
      questions: [{ question: "Merge 398-preclaim.md into main?", options: [{ label: "Yes" }, { label: "No" }] }],
    };
    const marked = {
      questions: [
        {
          question: `${escalationMarker(TASK, "commit")} Commit the work?`,
          options: [{ label: "Approve" }, { label: "Reject" }],
        },
      ],
    };
    for (const tool_input of [commit, merge, marked]) expect(hook(CONTAINER, tool_input)).toBeNull();
    expect(filedQuestions()).toHaveLength(0);
  });

  it("a task that cannot be established: no variable, no matching file, several matching files", () => {
    setup();
    expect(hook({ MAESTRO_WORKER_RUNTIME: "docker" })).toBeNull();
    expect(hook({ ...CONTAINER, MAESTRO_WORKER_BRANCH: "task-399" })).toBeNull();
    fs.writeFileSync(path.join(tasksDir(), "398-twin.md"), BODY);
    expect(hook()).toBeNull();
    expect(filedQuestions()).toHaveLength(0);
  });

  it("a host worker, an uncovered worker, and a task in no managed epic", () => {
    setup();
    expect(hook({ ...CONTAINER, MAESTRO_WORKER_RUNTIME: "" })).toBeNull();
    fs.rmSync(path.join(root, ".claude", "epics"), { recursive: true, force: true });
    setup({ worker: { ...DOCKER, manager_approval: false } });
    expect(hook()).toBeNull();
    fs.rmSync(root, { recursive: true, force: true });
    fs.mkdirSync(path.join(root, ".claude"), { recursive: true });
    setup({ epic: false });
    expect(hook()).toBeNull();
    expect(filedQuestions()).toHaveLength(0);
  });
});

describe("the Step 1 line (398)", () => {
  const cfg = { version: 3, start_skills: { maestro: ["confidence-check"], to_maestro_tasks: ["confidence-check"] } };

  it("a covered worker's line also routes start-skill questions to the manager, with the real commands", () => {
    setup({ config: cfg });
    const plain = step1({});
    const covered = step1(CONTAINER);
    expectContract(covered);
    const note = step1ManagerQuestionNote(TASK);
    expect(covered.stdout).toBe(
      plain.stdout.replace(" Then continue to Step 2.\n", ` ${note} Then continue to Step 2.\n`)
    );
    expect(covered.stdout).toContain("never left as text in this pane");
    expect(covered.stdout).toContain(
      `node .claude/scripts/maestro-epic.cjs question --task ${TASK} --file <question file>`
    );
    expect(covered.stdout).toContain(`node .claude/scripts/maestro-epic.cjs answer-check --task ${TASK}`);
  });

  it("everyone else gets today's line byte for byte", () => {
    setup({ config: cfg, worker: { ...DOCKER, manager_approval: false } });
    const plain = step1({});
    expectContract(plain);
    expect(plain.stdout).not.toContain("epic manager");
    const cases: Record<string, string>[] = [
      { ...CONTAINER, MAESTRO_WORKER_RUNTIME: "" }, // host
      CONTAINER, // uncovered
      { MAESTRO_WORKER_RUNTIME: "docker" }, // task not established
      { ...CONTAINER, MAESTRO_WORKER_BRANCH: "task-399" },
    ];
    for (const env of cases) {
      const res = step1(env);
      expectContract(res);
      expect(res.stdout).toBe(plain.stdout);
    }
    const tasksPlain = step1({}, ["--for", "to_maestro_tasks"]);
    expectContract(tasksPlain);
    for (const env of cases) {
      const res = step1(env, ["--for", "to_maestro_tasks"]);
      expectContract(res);
      expect(res.stdout).toBe(tasksPlain.stdout);
    }
  });

  it("every degenerate case is one line, exit 0 and empty stderr, in a Docker worker too", () => {
    setup({ config: cfg });
    const twin = path.join(tasksDir(), "398-twin.md");
    const cases: [string, Record<string, string>][] = [
      ["no branch", { MAESTRO_WORKER_RUNTIME: "docker" }],
      ["malformed branch", { ...CONTAINER, MAESTRO_WORKER_BRANCH: "main" }],
      ["no matching task", { ...CONTAINER, MAESTRO_WORKER_BRANCH: "task-399" }],
    ];
    for (const [, env] of cases) expectContract(step1(env));
    fs.writeFileSync(twin, BODY);
    expectContract(step1(CONTAINER));
    fs.rmSync(twin);
    fs.writeFileSync(path.join(root, ".git"), `gitdir: ${path.join(tmp, "nowhere", ".git")}\n`);
    expectContract(step1(CONTAINER));
    fs.rmSync(path.join(root, ".git"));
    fs.writeFileSync(
      path.join(root, ".claude", "maestro.json"),
      JSON.stringify({ version: 3, start_skills: { maestro: [], to_maestro_tasks: [] } })
    );
    const none = step1(CONTAINER);
    expectContract(none);
    expect(none.stdout).not.toContain("epic manager");
    fs.rmSync(path.join(root, ".claude", "maestro.json"));
    expectContract(step1(CONTAINER));
  });

  it("/to-maestro-tasks and a refused config keep today's line for a covered worker", () => {
    setup({ config: cfg });
    const tasksPlain = step1({}, ["--for", "to_maestro_tasks"]);
    const tasksCovered = step1(CONTAINER, ["--for", "to_maestro_tasks"]);
    expectContract(tasksCovered);
    expect(tasksCovered.stdout).toBe(tasksPlain.stdout);
    const plain = step1({});
    fs.writeFileSync(path.join(root, ".git"), `gitdir: ${path.join(tmp, "nowhere", ".git")}\n`);
    const refused = step1(CONTAINER);
    expectContract(refused);
    expect(refused.stdout).toBe(plain.stdout);
  });
});

describe("after the manager answers a pre-claim question, the worker goes on without a relaunch (398)", () => {
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();

  it("claim, set-session-workflow --task and worktree all succeed in the container", async () => {
    git(root, "init", "-q", "-b", "main");
    writeConfig(root, defaultish);
    await installRuntime(
      root,
      PLUGIN_ROOT,
      path.join(tmp, "report-defaults.sqlite"),
      path.join(tmp, "project-tags.sqlite"),
      path.join(tmp, "handoff-defaults.sqlite")
    );
    setup();
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "");
    try {
      stampSharedFiles(root); // the host stamps the shared files at launch
      fs.mkdirSync(sessionPathsFor(path.join(root, ".claude"), SID)!.dir, { recursive: true });

      // Step 1: the confidence check's question, before the claim, is filed for the manager.
      // The install registers the hook in the project, so its project copy runs (the plugin copy stands down).
      const projectHook = path.join(root, ".claude/scripts/maestro-worker-question-gate.cjs");
      expect(hook(CONTAINER, PLAIN, projectHook)?.permissionDecisionReason).toContain("q001");
      // The manager answers on the host: the task file gains the answer.
      recordAnswer(root, TASK, "Go ahead with the plan.", { id: "q001" });
    } finally {
      vi.unstubAllEnvs();
    }
    expect(fs.readFileSync(path.join(tasksDir(), TASK), "utf8")).toContain("Go ahead with the plan.");

    const env = pinnedEnv(tmp, { CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_SESSION_ID: SID, ...CONTAINER });
    const run = (script: string, args: string[]) => {
      const r = runScript([path.join(root, ".claude/scripts", script), ...args], { encoding: "utf8", env });
      return { code: r.status ?? -1, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
    };
    const claim = run("maestro-task-status.cjs", ["claim", TASK]);
    expect(claim.code, claim.out).toBe(0);
    expect(claim.out).toContain(`claimed "${TASK}"`);
    const wf = run("maestro-set-session-workflow.cjs", ["default", "--task", TASK]);
    expect(wf.code, wf.out).toBe(0);
    const wt = run("maestro-task-status.cjs", ["worktree", TASK]);
    expect(wt.code, wt.out).toBe(0);
    expect(wt.out).not.toContain("out of date");
    expect(fs.existsSync(path.join(tmp, "proj-task-398"))).toBe(true);
  });
});

describe("the Step 1 line variants (419)", () => {
  const SENTENCE =
    "While running them and choosing the workflow, open no source file: use the request or the task file and the skill list. A skill step of the workflow itself follows its own skill.";
  const cfgWith = (maestro: string[], to_maestro_tasks: string[]) => ({
    version: 3,
    start_skills: { maestro, to_maestro_tasks },
  });

  it("the /maestro line with start skills carries the no-source-file sentence before Step 2, and names only the configured skills", () => {
    setup({ config: cfgWith(["confidence-check"], []) });
    const host = step1({});
    expectContract(host);
    expect(host.stdout).toContain(SENTENCE);
    expect(host.stdout.indexOf(SENTENCE)).toBeLessThan(host.stdout.indexOf(" Then continue to Step 2."));
    expect(host.stdout).not.toContain("code-graph");
    expect(host.stdout).not.toContain("design-check");
  });

  it("the /to-maestro-tasks line is unchanged, byte for byte", () => {
    setup({ config: cfgWith([], ["confidence-check"]) });
    const res = step1({}, ["--for", "to_maestro_tasks"]);
    expectContract(res);
    expect(res.stdout).toBe(
      "Run these start skills now, in this order, and no others: /confidence-check. Use the Skill tool for each, in your own context. If a start skill says to stop or asks the user something, do that before the next step. Then continue with the next step.\n"
    );
    expect(res.stdout).not.toContain("open no source file");
  });

  it("no start skills: both lines print their none text, byte for byte", () => {
    setup({ config: cfgWith([], []) });
    expect(step1({}).stdout).toBe(
      "Step 1 — no start skills are configured for this project. Do nothing here; continue straight to Step 2.\n"
    );
    expect(step1({}, ["--for", "to_maestro_tasks"]).stdout).toBe(
      "No start skills are configured for this project. Do nothing here; continue with the next step.\n"
    );
  });

  it("a covered Docker worker's /maestro line carries both the sentence and the manager note, in that order", () => {
    setup({ config: cfgWith(["confidence-check"], []) });
    const covered = step1(CONTAINER);
    expectContract(covered);
    const note = step1ManagerQuestionNote(TASK);
    const at = covered.stdout.indexOf(SENTENCE);
    expect(at).toBeGreaterThanOrEqual(0);
    expect(covered.stdout.indexOf(note)).toBeGreaterThan(at);
    expect(covered.stdout.indexOf(" Then continue to Step 2.")).toBeGreaterThan(covered.stdout.indexOf(note));
  });
});
