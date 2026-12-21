// `385`: a running Docker worker takes the merge turn the host gives it, without a restart. The stale view is built
// as the 191, 221, 297 and 383 tests build it: the host writes state.json by rename (its stamp moves on) while the
// container keeps showing the old content. The host side runs the real epic and status CLIs; the container side
// runs the shipped approval guard and maestro-task-status.cjs as processes. Nothing is mocked.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import {
  addWorker,
  claimMergeTurn,
  finishWorker,
  mergeTurnOf,
  readTestRecord,
  releaseMergeTurn,
} from "../../src/core/epics.js";
import {
  MERGE_TURNS_DIR,
  TESTED_DIR,
  ensureScopeTurnDirs,
  newestTurnFromFiles,
  writeTurnFile,
} from "../../src/core/merge-turn-files.js";
import { isFreshShared, stampExisting } from "../../src/core/shared-stamp.js";
import { sessionPathsFor } from "../../src/core/session-paths.js";
import { pinnedEnv } from "../helpers/env.js";
import { runScript } from "../helpers/run-script.js";

const repoRoot = path.resolve(__dirname, "../../../..");
const scripts = path.join(repoRoot, "plugins/maestro/scripts");
const GATE = path.join(scripts, "maestro-human-review-gate.js");
const GUARD = path.join(scripts, "maestro-approval-guard.js");
const CLI = path.join(scripts, "maestro-epic.cjs");
const STATUS = path.join(scripts, "maestro-task-status.cjs");

const TASK = "385-foo.md";
const OTHER = "386-bar.md";
const EPIC = "e385";
const MANAGER = "maestro-mgr-385";
const MANAGER_SID = "mgr-385";
const WORKER_SID = "worker-385";
const BRANCH = "task-385";
const DOCKER = { MAESTRO_WORKER_RUNTIME: "docker" };
const STALE = "out of date in this container";

let tmp: string;
let root: string;
let wt: string;
/** The default branch's commit the manager hands over: newer than the task branch. */
let handed: string;

/** The host's environment: no Docker runtime, whatever this test process itself runs under. */
const env = (extra: NodeJS.ProcessEnv = {}) => {
  const out = pinnedEnv(tmp, { MAESTRO_APPROVALS_DIR: path.join(tmp, "approvals"), CLAUDE_PROJECT_DIR: root });
  delete out.MAESTRO_WORKER_RUNTIME;
  return Object.assign(out, extra);
};

function git(cwd: string, ...args: string[]): string {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", env: env() });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stdout}${r.stderr}`);
  return r.stdout.trim();
}
const head = (cwd: string) => git(cwd, "rev-parse", "HEAD");

function commitFile(cwd: string, rel: string, text: string): string {
  fs.writeFileSync(path.join(cwd, rel), text);
  git(cwd, "add", "--", rel);
  git(cwd, "commit", "-q", "-m", `change ${rel}`);
  return head(cwd);
}

const epicDir = () => path.join(root, ".claude", "epics", EPIC);
const stateFile = () => path.join(epicDir(), "state.json");
const readState = () => fs.readFileSync(stateFile(), "utf8");
const stateOf = () => JSON.parse(readState()) as Record<string, unknown>;
const turnsDir = () => path.join(epicDir(), MERGE_TURNS_DIR);
const testedDir = () => path.join(epicDir(), TESTED_DIR);
/** The numbered turn names in the folder, oldest first (the tombstones and turns alike). */
const turnNames = () =>
  fs.existsSync(turnsDir())
    ? fs
        .readdirSync(turnsDir())
        .filter((n) => /^\d/.test(n))
        .sort()
    : [];

/** The host's state.json write by rename (its stamp moves on) while the container still shows the old content. */
function hostThenStale(hostWrite: () => unknown): void {
  const seen = readState();
  hostWrite();
  stampExisting(stateFile()); // the host's stamp moves on for any write
  expect(readState()).not.toBe(seen);
  fs.writeFileSync(stateFile(), seen);
  expect(isFreshShared(stateFile())).toBe(false);
}

function writeSession(sid: string, state: object) {
  const p = sessionPathsFor(path.join(root, ".claude"), sid)!;
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.state, JSON.stringify(state));
  return p;
}

const cli = (args: string[], extra: NodeJS.ProcessEnv = {}) =>
  runScript([CLI, ...args], { cwd: root, encoding: "utf8", env: env(extra) });
/** The host's `merge-turn` (the manager's command, run on the host). */
const hostTurn = (task = TASK, base = handed) => cli(["merge-turn", task, "--base", base]);

/** The guard's answer for one call: null when it is allowed. */
function decide(toolName: string, toolInput: unknown, extra: NodeJS.ProcessEnv = DOCKER) {
  const res = runScript([GUARD], {
    input: JSON.stringify({ cwd: root, session_id: WORKER_SID, tool_name: toolName, tool_input: toolInput }),
    encoding: "utf8",
    env: env(extra),
  });
  expect(res.status, res.stderr).toBe(0);
  if (!res.stdout.trim()) return null;
  const out = JSON.parse(res.stdout).hookSpecificOutput as {
    permissionDecision: string;
    permissionDecisionReason: string;
  };
  return { decision: out.permissionDecision, reason: out.permissionDecisionReason };
}
const bash = (command: string, extra?: NodeJS.ProcessEnv) => decide("Bash", { command }, extra);
const theMerge = () => `git -C ${wt} merge ${handed}`;

/** A refusal that tells the manager to relaunch the worker: the stale-view refusal. */
function expectRelaunch(out: ReturnType<typeof decide>, label = "") {
  expect(out?.decision, label).toBe("deny");
  expect(out?.reason, label).toContain("--resume");
  expect(out?.reason, label).not.toContain("approval-request");
}

/** The user approves `stop` at `commit` through the manager session: escalate, ask, record the answer. */
function userApproves(stop: "commit" | "merge", commit: string) {
  const at = ["--task", TASK, "--stop", stop, "--commit", commit];
  const esc = cli(["approval-escalate", ...at, "--reason", "user-approval"]);
  expect(esc.status, esc.stderr).toBe(0);
  const question = /^\s*(\[approval-escalation:[^\n]*)$/m.exec(esc.stdout)![1]!.trim();
  runScript([GATE], {
    input: JSON.stringify({
      cwd: root,
      session_id: MANAGER_SID,
      hook_event_name: "PostToolUse",
      tool_name: "AskUserQuestion",
      tool_input: { questions: [{ question }] },
      tool_response: { answers: { [question]: "Approve" } },
    }),
    encoding: "utf8",
    env: env(),
  });
  expect(cli(["approval-check", ...at]).stdout).toMatch(/^APPROVED/);
}

function setVerify(command: string) {
  // The container runs tested from the worktree, which reads its own .claude/maestro.json: write both.
  const config = JSON.stringify({ version: 3, approvals_in_manager: true, verify_command: command });
  for (const dir of [root, wt]) {
    fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".claude", "maestro.json"), config);
  }
}

function makeProject() {
  root = path.join(tmp, "proj");
  wt = path.join(tmp, `proj-${BRANCH}`);
  fs.mkdirSync(root, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(root, ".gitignore"), ".claude/\n");
  git(root, "add", ".gitignore");
  commitFile(root, "app.txt", "one\n");
  git(root, "worktree", "add", "-q", "-b", BRANCH, wt, "main");
  commitFile(wt, "work.txt", "work\n");
  handed = commitFile(root, "main.txt", "from main\n");

  const tasks = path.join(root, ".claude", "maestro-tasks");
  fs.mkdirSync(tasks, { recursive: true });
  setVerify("true");
  fs.writeFileSync(
    path.join(tasks, "status.json"),
    JSON.stringify({ [TASK]: { status: "ready", epic: EPIC }, [OTHER]: { status: "ready", epic: EPIC } })
  );
  fs.mkdirSync(epicDir(), { recursive: true });
  fs.writeFileSync(
    stateFile(),
    JSON.stringify({ created_at: "2026-01-01T00:00:00.000Z", manager: { name: MANAGER }, workers: [], log: [] })
  );
  const mgr = writeSession(MANAGER_SID, { session_name: MANAGER, session_name_role: "manager" });
  fs.writeFileSync(path.join(mgr.dir, "heartbeat"), "");
  writeSession(WORKER_SID, {
    active_task: TASK,
    workflow: "Feature",
    plan: { steps: [{ label: "commit", status: "pending" }] },
  });
  addWorker(root, EPIC, WORKER_SID, TASK, undefined, { runtime: "docker", manager_approval: true });
}

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "maestro-385-")));
  makeProject();
});
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("the handed merge passes a stale Docker view once the host gives the turn (385)", () => {
  it("the gate lets the handed merge through after the host's merge-turn, and the merge runs", () => {
    userApproves("commit", head(wt));
    hostThenStale(() => expect(hostTurn().status).toBe(0));
    expect(isFreshShared(stateFile())).toBe(false); // the view is still stale
    expect(bash(theMerge())).toBeNull();
    git(wt, "merge", "--no-edit", handed);
    expect(git(wt, "rev-parse", "HEAD^2")).toBe(handed);
  }, 60_000);

  it("the same stale view refuses when the turn is in state.json only, as the state-only path did before (385)", () => {
    userApproves("commit", head(wt));
    hostThenStale(() => {
      const s = stateOf();
      fs.writeFileSync(stateFile(), JSON.stringify({ ...s, merge_turn: { task: TASK, base: handed, at: "x" } }));
      stampExisting(stateFile());
    });
    expect(turnNames()).toEqual([]); // no file: the turn exists only in state.json
    expectRelaunch(bash(theMerge()));
  }, 60_000);

  it("a stale view with no turn at all still refuses with the relaunch", () => {
    userApproves("commit", head(wt));
    hostThenStale(() => fs.writeFileSync(stateFile(), JSON.stringify({ ...stateOf(), log: [{ at: "host" }] })));
    expectRelaunch(bash(theMerge()));
  }, 60_000);
});

describe("a stale view refuses a turn the host has released or superseded (385)", () => {
  it("a released turn is refused", () => {
    userApproves("commit", head(wt));
    expect(hostTurn().status).toBe(0);
    hostThenStale(() => expect(cli(["merge-turn", TASK, "--release"]).status).toBe(0));
    expectRelaunch(bash(theMerge()), "released");
  }, 60_000);

  it("a turn file left in the folder after its release is refused", () => {
    userApproves("commit", head(wt));
    expect(hostTurn().status).toBe(0);
    const [live] = turnNames();
    hostThenStale(() => expect(cli(["merge-turn", TASK, "--release"]).status).toBe(0));
    fs.writeFileSync(path.join(turnsDir(), live!), ""); // the old turn file is back beside the tombstone
    expect(newestTurnFromFiles(epicDir())).toBeNull();
    expectRelaunch(bash(theMerge()), "left turn");
  }, 60_000);

  it("a newer turn file for another task is refused", () => {
    userApproves("commit", head(wt));
    hostThenStale(() => expect(hostTurn().status).toBe(0));
    writeTurnFile(epicDir(), OTHER, handed); // a later turn, for another task, in a new file
    expectRelaunch(bash(theMerge()), "other task");
  }, 60_000);

  it("a turn naming another commit is refused", () => {
    userApproves("commit", head(wt));
    const older = git(root, "rev-parse", "HEAD~1");
    hostThenStale(() => expect(hostTurn(TASK, older).status).toBe(0));
    expectRelaunch(bash(theMerge()), "other commit");
  }, 60_000);

  it("a claim refused because another task holds the turn writes no turn file", () => {
    expect(hostTurn().status).toBe(0);
    const before = turnNames();
    const r = hostTurn(OTHER, handed);
    expect(r.stdout + r.stderr).toContain("holds the merge turn");
    expect(turnNames()).toEqual(before);
    expect(stateOf().merge_turn).toMatchObject({ task: TASK });
  });
});

describe("tested on a stale Docker view records its result in .tested and leaves state.json alone (385)", () => {
  /** The branch holds the handed commit (the worker's merge); the suite is a marker file the test can see. */
  function mergeWithSuite() {
    git(wt, "merge", "-q", "--no-edit", handed);
    const ran = path.join(tmp, "suite-ran");
    setVerify(`node -e "require('fs').writeFileSync('${ran}','x')"`);
    return ran;
  }
  /** The host gives the turn after the merge; the container's view then goes stale. */
  function mergedAndStale() {
    const ran = mergeWithSuite();
    hostThenStale(() => expect(hostTurn().status).toBe(0));
    return { ran, seen: readState() };
  }
  const tested = (task = TASK, base = handed) =>
    runScript([STATUS, "tested", task, "--base", base], {
      cwd: wt,
      encoding: "utf8",
      env: env({ ...DOCKER, CLAUDE_PROJECT_DIR: wt }), // as the container runs it: the worktree is the project
    });

  it("runs the suite, writes .tested/<task>.json for the branch tip, and state.json is byte-identical", () => {
    const { ran, seen } = mergedAndStale();
    const r = tested();
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toContain(`as ${TESTED_DIR}/${TASK}.json`);
    expect(fs.existsSync(ran)).toBe(true);
    expect(readState()).toBe(seen);
    const rec = JSON.parse(fs.readFileSync(path.join(testedDir(), `${TASK}.json`), "utf8")) as Record<string, unknown>;
    expect(rec).toMatchObject({ commit: head(wt), result: "green" });
  }, 60_000);

  it("a released turn on the stale view refuses before the suite runs and writes no record", () => {
    const ran = mergeWithSuite();
    expect(hostTurn().status).toBe(0);
    hostThenStale(() => expect(cli(["merge-turn", TASK, "--release"]).status).toBe(0));
    const r = tested();
    expect(r.status).toBe(1);
    expect(r.stdout).toContain(STALE);
    expect(fs.existsSync(ran)).toBe(false);
    expect(fs.existsSync(path.join(testedDir(), `${TASK}.json`))).toBe(false);
  }, 60_000);

  it("the host reads that record for a Docker worker: on the branch tip it wins over a later off-tip state record", () => {
    mergedAndStale();
    expect(tested().status).toBe(0);
    // A state.json record for an older commit, written later: the host's record on the tip still wins.
    const s = stateOf();
    fs.writeFileSync(
      stateFile(),
      JSON.stringify({
        ...s,
        tested: { [TASK]: { task: TASK, commit: handed, base: handed, result: "red", at: "2099-01-01T00:00:00.000Z" } },
      })
    );
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "");
    const rec = readTestRecord(root, TASK, head(wt), env());
    expect(rec).toMatchObject({ commit: head(wt), result: "green" });
  }, 60_000);
});

describe("the host reads a .tested file only for a Docker worker's task (385)", () => {
  function writeTested(record: unknown) {
    fs.mkdirSync(testedDir(), { recursive: true });
    fs.writeFileSync(path.join(testedDir(), `${TASK}.json`), JSON.stringify(record));
  }
  const tip = () => head(wt);
  const green = (over: Record<string, unknown> = {}) => ({
    task: TASK,
    commit: tip(),
    base: handed,
    result: "green",
    at: "2026-01-01T00:00:00.000Z",
    ...over,
  });

  it("a host-runtime task ignores the file: no worker recorded as Docker means the state record only", () => {
    writeTested(green());
    const s = stateOf();
    fs.writeFileSync(stateFile(), JSON.stringify({ ...s, workers: [] }));
    expect(readTestRecord(root, TASK, tip(), env())).toBeNull();
  });

  it("a Docker task reads the file when the state holds no record", () => {
    writeTested(green());
    expect(readTestRecord(root, TASK, tip(), env())).toMatchObject({ commit: tip(), result: "green" });
  });

  it("a file whose task field names another task, or one over 64 KiB, is ignored", () => {
    writeTested(green({ task: OTHER }));
    expect(readTestRecord(root, TASK, tip(), env())).toBeNull();
    fs.writeFileSync(path.join(testedDir(), `${TASK}.json`), " ".repeat(70 * 1024) + JSON.stringify(green()));
    expect(readTestRecord(root, TASK, tip(), env())).toBeNull();
  });
});

describe("host commands take the turn and base only from state.json (385)", () => {
  it("a newer turn file another task forged does not change mergeTurnOf, claim or release on the host", () => {
    expect(hostTurn().status).toBe(0);
    writeTurnFile(epicDir(), OTHER, handed); // a newer file: a stale container could write it
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "");
    expect(mergeTurnOf(root, EPIC)).toMatchObject({ task: TASK, base: handed });
    expect(claimMergeTurn(root, EPIC, OTHER, handed).ok).toBe(false);
    expect(releaseMergeTurn(root, EPIC, OTHER)).toBe(false);
    expect(stateOf().merge_turn).toMatchObject({ task: TASK, base: handed });
  });

  it("the handed merge on a fresh view is judged by state.json, whatever a file says", () => {
    userApproves("commit", head(wt));
    expect(hostTurn().status).toBe(0);
    writeTurnFile(epicDir(), OTHER, handed);
    expect(isFreshShared(stateFile())).toBe(true);
    expect(bash(theMerge())).toBeNull();
  }, 60_000);
});

describe("the turn file parser never reads a malformed or tied name as a turn (385)", () => {
  const pad = (n: number) => String(n).padStart(12, "0");
  function scopeWith(names: string[]) {
    const scope = fs.mkdtempSync(path.join(tmp, "scope-"));
    fs.mkdirSync(path.join(scope, MERGE_TURNS_DIR), { recursive: true });
    for (const n of names) fs.writeFileSync(path.join(scope, MERGE_TURNS_DIR, n), "");
    return scope;
  }

  it("a tie on the newest seq is no turn", () => {
    const scope = scopeWith([
      `${pad(1)}-${TASK}-${handed}`,
      `${pad(2)}-${TASK}-${handed}`,
      `${pad(2)}-${OTHER}-${handed}`,
    ]);
    expect(newestTurnFromFiles(scope)).toBeNull();
  });

  it("a malformed newest name is skipped, and the valid older turn is read", () => {
    const scope = scopeWith([`${pad(1)}-${TASK}-${handed}`, `${pad(3)}-${TASK}-XYZ`]);
    expect(newestTurnFromFiles(scope)).toMatchObject({ task: TASK, base: handed });
  });
});

describe("finish-worker tombstones the turn it ends, and a stale view then sees no turn (385)", () => {
  it("the turn holder's finish-worker is a tombstone: the stale view has no turn and the handed merge is refused", () => {
    userApproves("commit", head(wt));
    expect(hostTurn().status).toBe(0);
    hostThenStale(() => finishWorker(root, EPIC, WORKER_SID, tmp));
    vi.stubEnv("MAESTRO_WORKER_RUNTIME", "docker");
    expect(mergeTurnOf(root, EPIC)).toBeNull();
    expectRelaunch(bash(theMerge()), "finished worker");
  }, 60_000);

  it("finish-worker for a task that does not hold the newest turn writes no tombstone", () => {
    expect(hostTurn().status).toBe(0);
    addWorker(root, EPIC, "worker-386", OTHER, undefined, { runtime: "docker", manager_approval: true });
    const before = turnNames();
    finishWorker(root, EPIC, "worker-386", tmp);
    expect(turnNames()).toEqual(before);
    expect(newestTurnFromFiles(epicDir())).toMatchObject({ task: TASK, base: handed });
  });
});

describe("a .tested record the container wrote is read only when it is a plain, valid file (385)", () => {
  const tip = () => head(wt);
  const recordPath = () => path.join(testedDir(), `${TASK}.json`);
  const valid = (over: Record<string, unknown> = {}) => ({
    task: TASK,
    commit: tip(),
    base: handed,
    result: "green",
    at: "2026-01-01T00:00:00.000Z",
    ...over,
  });
  const writeRecord = (record: unknown) => {
    fs.mkdirSync(testedDir(), { recursive: true });
    fs.writeFileSync(recordPath(), JSON.stringify(record));
  };

  it("a symlinked record is ignored", () => {
    fs.mkdirSync(testedDir(), { recursive: true });
    const elsewhere = path.join(tmp, "elsewhere.json");
    fs.writeFileSync(elsewhere, JSON.stringify(valid()));
    fs.symlinkSync(elsewhere, recordPath());
    expect(readTestRecord(root, TASK, tip(), env())).toBeNull();
  });

  it("a hard-linked record (two names) is ignored", () => {
    writeRecord(valid());
    fs.linkSync(recordPath(), path.join(tmp, "alias.json"));
    expect(readTestRecord(root, TASK, tip(), env())).toBeNull();
  });

  it("a record in a symlinked .tested folder is ignored", () => {
    const elsewhere = path.join(tmp, "elsewhere-tested");
    fs.mkdirSync(elsewhere, { recursive: true });
    fs.writeFileSync(path.join(elsewhere, `${TASK}.json`), JSON.stringify(valid()));
    fs.rmSync(testedDir(), { recursive: true, force: true });
    fs.symlinkSync(elsewhere, testedDir());
    expect(readTestRecord(root, TASK, tip(), env())).toBeNull();
  });

  it.each([
    ["a commit that is not a sha", { commit: "zz-not-a-sha" }],
    ["a result that is neither green nor red", { result: "amber" }],
  ])("a record with %s is ignored", (_label, over) => {
    writeRecord(valid(over));
    expect(readTestRecord(root, TASK, tip(), env())).toBeNull();
  });
});

describe("the turn and tested folders exist before a container starts (385)", () => {
  it("ensureScopeTurnDirs creates both with a .gitignore of *", () => {
    fs.rmSync(turnsDir(), { recursive: true, force: true });
    fs.rmSync(testedDir(), { recursive: true, force: true });
    ensureScopeTurnDirs(root);
    for (const sub of [MERGE_TURNS_DIR, TESTED_DIR]) {
      expect(fs.readFileSync(path.join(epicDir(), sub, ".gitignore"), "utf8")).toBe("*\n");
    }
  });
});
